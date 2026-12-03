import type {
  BookChanges,
  BookCover,
  BookDetail,
  BookSummary,
  NewBook,
  StoredChapterFeed,
} from '@epicfeed/library';
import {
  COVER_MAX_BYTES,
  MAX_BOOK_REQUEST_BYTES,
  SERVER_FILE_LIMITS,
  createBookRequestSchema,
  updateBookRequestSchema,
} from '@epicfeed/library';
import type { UserId } from '@epicfeed/shared';
import { DomainError, parseId } from '@epicfeed/shared';
import * as z from 'zod';
import {
  apiError,
  apiOk,
  matchesEtag,
  isSameOrigin,
  readLimited,
  readLimitedBytes,
} from '@/server/http';

/**
 * Handler dei libri per la web app (ADR 0022), con la sessione dello
 * studente: libreria, foglio *Nuovo libro*, scheda del libro, *Studia*,
 * cancellazione e lettura di un capitolo. Funzioni pure rispetto alle
 * dipendenze, provate senza database né Next.js.
 */
export interface BooksHandlerDeps {
  /** Utente della sessione, oppure `null` se non autenticato. */
  readonly currentUserId: () => Promise<string | null>;
  readonly listBooks: (userId: UserId) => Promise<BookSummary[]>;
  readonly createBook: (
    userId: UserId,
    book: NewBook,
  ) => Promise<{ bookId: string; created: boolean }>;
  readonly getBook: (userId: UserId, bookId: string) => Promise<BookDetail>;
  readonly updateBook: (
    userId: UserId,
    bookId: string,
    changes: BookChanges,
  ) => Promise<BookDetail>;
  readonly deleteBook: (userId: UserId, bookId: string) => Promise<void>;
  readonly getChapterFeed: (
    userId: UserId,
    bookId: string,
    position: number,
  ) => Promise<StoredChapterFeed>;
  readonly saveCover: (userId: UserId, bookId: string, data: Uint8Array) => Promise<void>;
  readonly getCover: (userId: UserId, bookId: string) => Promise<BookCover>;
  /** Copia temporanea del file per Claude Desktop (ADR 0027). */
  readonly saveFilePart: (
    userId: UserId,
    bookId: string,
    part: number,
    data: Uint8Array,
  ) => Promise<void>;
  readonly completeFile: (userId: UserId, bookId: string) => Promise<void>;
  readonly logError: (error: unknown) => void;
}

const NO_BOOK = 'Libro non trovato.';

/** Posizione di un capitolo nel percorso. */
const positionSchema = z.coerce.number().int().min(0).max(199);

async function authenticate(deps: BooksHandlerDeps): Promise<UserId | Response> {
  const rawUser = await deps.currentUserId();
  if (!rawUser) return apiError('UNAUTHORIZED', 'Accedi a EpicFeed per vedere i tuoi libri.');
  return parseId(rawUser, 'UserId');
}

/**
 * Traduce gli errori in risposte: regole del dominio con il loro messaggio,
 * errori inattesi registrati senza dettagli.
 */
function failure(error: unknown, deps: BooksHandlerDeps, notFound = NO_BOOK): Response {
  if (error instanceof DomainError) {
    if (error.code === 'NOT_FOUND') return apiError('NOT_FOUND', notFound);
    if (error.code === 'LIMIT_REACHED') return apiError('CONFLICT', error.message);
    return apiError('INVALID_CONTENT', error.message);
  }
  deps.logError(error);
  return apiError('INTERNAL', 'Errore del server. Riprova più tardi.');
}

/** Legge e valida il corpo JSON di una richiesta della web app. */
async function readBody<T>(
  request: Request,
  schema: z.ZodType<T>,
  invalid: string,
): Promise<{ data: T } | Response> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  const raw =
    declared > MAX_BOOK_REQUEST_BYTES ? null : await readLimited(request, MAX_BOOK_REQUEST_BYTES);
  if (raw === null) return apiError('PAYLOAD_TOO_LARGE', 'Richiesta troppo grande.');
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return apiError('INVALID_REQUEST', 'Il corpo della richiesta non è JSON valido.');
  }
  const parsed = schema.safeParse(json);
  return parsed.success ? { data: parsed.data } : apiError('INVALID_REQUEST', invalid);
}

/** Id del libro dal percorso, in minuscolo, oppure `null`. */
function bookIdFrom(raw: string): string | null {
  const parsed = z.uuid().safeParse(raw);
  return parsed.success ? parsed.data.toLowerCase() : null;
}

/**
 * `GET /api/books`: la libreria, dal libro più recente, con l'avanzamento.
 *
 * @param deps - Servizi.
 * @returns La risposta HTTP `{ books }`.
 */
export async function handleListBooks(deps: BooksHandlerDeps): Promise<Response> {
  const userId = await authenticate(deps);
  if (userId instanceof Response) return userId;
  try {
    return apiOk({ books: await deps.listBooks(userId) });
  } catch (error) {
    return failure(error, deps);
  }
}

/**
 * `POST /api/books`: *Crea il feed* nel foglio *Nuovo libro*. Lo stesso file
 * aggiunto di nuovo restituisce il libro che c'è già.
 *
 * @param request - Richiesta HTTP (corpo: `createBookRequestSchema`).
 * @param deps - Servizi.
 * @returns `201` se nuovo, `200` se c'era già, con `{ bookId }`.
 */
export async function handleCreateBook(
  request: Request,
  deps: BooksHandlerDeps,
): Promise<Response> {
  // Cookie di sessione: solo dalla web app stessa (difesa da CSRF).
  if (!isSameOrigin(request)) return apiError('FORBIDDEN', 'Richiesta non ammessa.');
  const userId = await authenticate(deps);
  if (userId instanceof Response) return userId;
  const body = await readBody(request, createBookRequestSchema, 'Il libro non ha la forma attesa.');
  if (body instanceof Response) return body;
  try {
    const result = await deps.createBook(userId, toNewBook(body.data));
    return apiOk({ bookId: result.bookId }, result.created ? 201 : 200);
  } catch (error) {
    return failure(error, deps);
  }
}

/**
 * Converte la richiesta validata nel libro del dominio, senza i campi assenti.
 *
 * @param data - Richiesta di creazione.
 * @returns Il libro da creare.
 */
export function toNewBook(data: z.infer<typeof createBookRequestSchema>): NewBook {
  const { author, pageCount, chapters, ...rest } = data;
  return {
    ...rest,
    ...(author === undefined ? {} : { author }),
    ...(pageCount === undefined ? {} : { pageCount }),
    chapters: chapters.map(({ pageStart, pageEnd, href, ...chapter }) => ({
      ...chapter,
      ...(pageStart === undefined ? {} : { pageStart }),
      ...(pageEnd === undefined ? {} : { pageEnd }),
      ...(href === undefined ? {} : { href }),
    })),
  };
}

/**
 * `GET /api/books/:id`: scheda del libro con i capitoli.
 *
 * @param rawId - Id dal percorso.
 * @param deps - Servizi.
 * @returns La risposta HTTP `{ book }`.
 */
export async function handleGetBook(rawId: string, deps: BooksHandlerDeps): Promise<Response> {
  const userId = await authenticate(deps);
  if (userId instanceof Response) return userId;
  const bookId = bookIdFrom(rawId);
  if (!bookId) return apiError('NOT_FOUND', NO_BOOK);
  try {
    return apiOk({ book: await deps.getBook(userId, bookId) });
  } catch (error) {
    return failure(error, deps);
  }
}

/**
 * `PATCH /api/books/:id`: titolo, lunghezza, capitoli inclusi o modalità
 * (*Studia*). Cambiare modalità rimette in coda il libro per Claude Desktop.
 *
 * @param request - Richiesta HTTP (corpo: `updateBookRequestSchema`).
 * @param rawId - Id dal percorso.
 * @param deps - Servizi.
 * @returns Il libro aggiornato.
 */
export async function handleUpdateBook(
  request: Request,
  rawId: string,
  deps: BooksHandlerDeps,
): Promise<Response> {
  if (!isSameOrigin(request)) return apiError('FORBIDDEN', 'Richiesta non ammessa.');
  const userId = await authenticate(deps);
  if (userId instanceof Response) return userId;
  const bookId = bookIdFrom(rawId);
  if (!bookId) return apiError('NOT_FOUND', NO_BOOK);
  const body = await readBody(
    request,
    updateBookRequestSchema,
    'Le modifiche non hanno la forma attesa.',
  );
  if (body instanceof Response) return body;
  try {
    return apiOk({ book: await deps.updateBook(userId, bookId, body.data) });
  } catch (error) {
    return failure(error, deps);
  }
}

/**
 * `DELETE /api/books/:id`: cancella libro, capitoli e feed.
 *
 * @param request - Richiesta HTTP.
 * @param rawId - Id dal percorso.
 * @param deps - Servizi.
 * @returns `204`, oppure `404`.
 */
export async function handleDeleteBook(
  request: Request,
  rawId: string,
  deps: BooksHandlerDeps,
): Promise<Response> {
  if (!isSameOrigin(request)) return apiError('FORBIDDEN', 'Richiesta non ammessa.');
  const userId = await authenticate(deps);
  if (userId instanceof Response) return userId;
  const bookId = bookIdFrom(rawId);
  if (!bookId) return apiError('NOT_FOUND', NO_BOOK);
  try {
    await deps.deleteBook(userId, bookId);
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return failure(error, deps);
  }
}

/**
 * `GET /api/books/:id/chapters/:position`: feed di un capitolo pronto.
 *
 * @param rawId - Id del libro dal percorso.
 * @param rawPosition - Posizione del capitolo dal percorso.
 * @param deps - Servizi.
 * @returns La risposta HTTP `{ chapter }`, `404` se il capitolo non è pronto.
 */
export async function handleGetChapterFeed(
  rawId: string,
  rawPosition: string,
  deps: BooksHandlerDeps,
): Promise<Response> {
  const userId = await authenticate(deps);
  if (userId instanceof Response) return userId;
  const bookId = bookIdFrom(rawId);
  const position = positionSchema.safeParse(rawPosition);
  const notReady = 'Capitolo non ancora pronto.';
  if (!bookId || !position.success) return apiError('NOT_FOUND', notReady);
  try {
    return apiOk({ chapter: await deps.getChapterFeed(userId, bookId, position.data) });
  } catch (error) {
    return failure(error, deps, notReady);
  }
}

/**
 * `PUT /api/books/:id/cover`: copertina scelta nel foglio *Nuovo libro* o con
 * *cambia* (JPEG ridisegnato dall'app, al massimo 300 KB).
 *
 * @param request - Richiesta HTTP (corpo: byte `image/jpeg`).
 * @param rawId - Id dal percorso.
 * @param deps - Servizi.
 * @returns `{ saved: true }`.
 */
export async function handlePutCover(
  request: Request,
  rawId: string,
  deps: BooksHandlerDeps,
): Promise<Response> {
  if (!isSameOrigin(request)) return apiError('FORBIDDEN', 'Richiesta non ammessa.');
  const userId = await authenticate(deps);
  if (userId instanceof Response) return userId;
  const bookId = bookIdFrom(rawId);
  if (!bookId) return apiError('NOT_FOUND', NO_BOOK);
  const data = await readCover(request);
  if (data instanceof Response) return data;
  try {
    await deps.saveCover(userId, bookId, data);
    return apiOk({ saved: true });
  } catch (error) {
    return failure(error, deps);
  }
}

/**
 * Legge il corpo di una copertina: `image/jpeg`, non vuoto, entro
 * {@link COVER_MAX_BYTES}. Il contenuto lo controlla poi il dominio.
 *
 * @param request - Richiesta HTTP.
 * @returns I byte, oppure la risposta d'errore.
 */
export async function readCover(request: Request): Promise<Uint8Array | Response> {
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'image/jpeg') {
    return apiError('INVALID_REQUEST', 'La copertina deve essere un’immagine JPEG.');
  }
  const declared = Number(request.headers.get('content-length') ?? 0);
  const data = declared > COVER_MAX_BYTES ? null : await readLimitedBytes(request, COVER_MAX_BYTES);
  if (data === null) return apiError('PAYLOAD_TOO_LARGE', 'La copertina supera 300 KB.');
  if (data.length === 0) return apiError('INVALID_REQUEST', 'La copertina è vuota.');
  return data;
}

/**
 * `GET /api/books/:id/cover`: la copertina, solo al proprietario. L'app la
 * chiede con `?v=` uguale alla data del libro, quindi il browser può tenerla
 * a lungo; l'ETag evita di riscaricarla quando la data è la stessa.
 *
 * @param request - Richiesta HTTP (`If-None-Match` facoltativo).
 * @param rawId - Id dal percorso.
 * @param deps - Servizi.
 * @returns L'immagine, `304` o un errore.
 */
export async function handleGetCover(
  request: Request,
  rawId: string,
  deps: BooksHandlerDeps,
): Promise<Response> {
  const userId = await authenticate(deps);
  if (userId instanceof Response) return userId;
  const bookId = bookIdFrom(rawId);
  if (!bookId) return apiError('NOT_FOUND', NO_BOOK);
  try {
    const cover = await deps.getCover(userId, bookId);
    const etag = `"${String(Date.parse(cover.updatedAt))}"`;
    const headers = {
      'Cache-Control': 'private, max-age=2592000',
      ETag: etag,
      'X-Content-Type-Options': 'nosniff',
    };
    if (matchesEtag(request.headers.get('if-none-match'), etag)) {
      return new Response(null, { status: 304, headers });
    }
    return new Response(cover.data.slice().buffer, {
      status: 200,
      headers: { ...headers, 'Content-Type': 'image/jpeg' },
    });
  } catch (error) {
    return failure(error, deps, 'Copertina non trovata.');
  }
}

/** Indice di una parte del file nel percorso (al massimo 13 parti da 4 MB). */
const filePartSchema = z.coerce.number().int().min(0).max(12);

/**
 * `PUT /api/books/:id/file/:part`: una parte del file del libro (ADR 0027),
 * caricata dall'app perché Claude Desktop possa elaborarlo anche se il file
 * non è sul PC. Le parti sono da 4 MB, sotto il limite di 4,5 MB per
 * richiesta delle funzioni Vercel.
 *
 * @param request - Richiesta HTTP (corpo: byte `application/octet-stream`).
 * @param rawId - Id del libro dal percorso.
 * @param rawPart - Indice della parte dal percorso.
 * @param deps - Servizi.
 * @returns `{ saved: true }`.
 */
export async function handlePutFilePart(
  request: Request,
  rawId: string,
  rawPart: string,
  deps: BooksHandlerDeps,
): Promise<Response> {
  if (!isSameOrigin(request)) return apiError('FORBIDDEN', 'Richiesta non ammessa.');
  const userId = await authenticate(deps);
  if (userId instanceof Response) return userId;
  const bookId = bookIdFrom(rawId);
  if (!bookId) return apiError('NOT_FOUND', NO_BOOK);
  const part = filePartSchema.safeParse(rawPart);
  if (!part.success) return apiError('INVALID_REQUEST', 'Parte del file non valida.');
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/octet-stream') {
    return apiError('INVALID_REQUEST', 'La parte del file deve essere application/octet-stream.');
  }
  const limit = SERVER_FILE_LIMITS.partBytes;
  const declared = Number(request.headers.get('content-length') ?? 0);
  const data = declared > limit ? null : await readLimitedBytes(request, limit);
  if (data === null) return apiError('PAYLOAD_TOO_LARGE', 'La parte del file supera 4 MB.');
  try {
    await deps.saveFilePart(userId, bookId, part.data, data);
    return apiOk({ saved: true });
  } catch (error) {
    return failure(error, deps);
  }
}

/**
 * `POST /api/books/:id/file`: tutte le parti sono arrivate. Il server
 * controlla numero e dimensione totale prima di rendere il file leggibile a
 * Claude Desktop.
 *
 * @param request - Richiesta HTTP.
 * @param rawId - Id del libro dal percorso.
 * @param deps - Servizi.
 * @returns `{ fileOnServer: true }`, oppure `422` se mancano parti.
 */
export async function handleCompleteFile(
  request: Request,
  rawId: string,
  deps: BooksHandlerDeps,
): Promise<Response> {
  if (!isSameOrigin(request)) return apiError('FORBIDDEN', 'Richiesta non ammessa.');
  const userId = await authenticate(deps);
  if (userId instanceof Response) return userId;
  const bookId = bookIdFrom(rawId);
  if (!bookId) return apiError('NOT_FOUND', NO_BOOK);
  try {
    await deps.completeFile(userId, bookId);
    return apiOk({ fileOnServer: true });
  } catch (error) {
    return failure(error, deps);
  }
}
