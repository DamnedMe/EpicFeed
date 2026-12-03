import type {
  BookDetail,
  BookMode,
  BookProgress,
  BookToProcess,
  ChapterFeedDraft,
  NewBook,
} from '@epicfeed/library';
import {
  ChapterFeedValidationError,
  MAX_BOOK_REQUEST_BYTES,
  MAX_CHAPTER_FEED_BYTES,
  chapterErrorRequestSchema,
  createBookRequestSchema,
  saveChapterFeedRequestSchema,
} from '@epicfeed/library';
import type { UserId } from '@epicfeed/shared';
import * as z from 'zod';
import { apiError, apiOk } from '@/server/http';
import type { GenerationAccessDeps } from '@/server/generation-api';
import { authorize, domainErrorResponse, readJsonBody, zodIssues } from '@/server/generation-api';
import { readCover, toNewBook } from './books-handler';

/**
 * API dei libri per Claude Desktop (ADR 0022), con il token "genera":
 * `importa_libro` crea il libro, `libri_da_elaborare` elenca i capitoli da
 * fare, `leggi_capitolo` legge la scheda del libro e `salva_feed_capitolo`
 * salva il feed o segnala un capitolo che non si riesce a elaborare.
 */
export interface BookGenerationDeps extends GenerationAccessDeps {
  createBook(userId: UserId, book: NewBook): Promise<{ bookId: string; created: boolean }>;
  listBooksToProcess(userId: UserId): Promise<BookToProcess[]>;
  getBook(userId: UserId, bookId: string): Promise<BookDetail>;
  saveChapterFeed(
    userId: UserId,
    bookId: string,
    position: number,
    input: { mode: BookMode; promptVersion: string; feed: ChapterFeedDraft },
  ): Promise<BookProgress>;
  reportChapterError(
    userId: UserId,
    bookId: string,
    position: number,
    error: string,
  ): Promise<void>;
  saveCover(userId: UserId, bookId: string, data: Uint8Array): Promise<void>;
  /** Parte della copia del file sul server (ADR 0027). */
  readFilePart(userId: UserId, bookId: string, part: number): Promise<Uint8Array>;
}

const SUBJECT = 'Il feed del capitolo';
const NO_BOOK = 'Libro o capitolo non trovato tra i tuoi libri.';

/** Id del libro e posizione del capitolo dal percorso, oppure `null`. */
function pathFrom(
  rawId: string,
  rawPosition?: string,
): { bookId: string; position: number } | null {
  const id = z.uuid().safeParse(rawId);
  const position = z.coerce
    .number()
    .int()
    .min(0)
    .max(199)
    .safeParse(rawPosition ?? '0');
  return id.success && position.success
    ? { bookId: id.data.toLowerCase(), position: position.data }
    : null;
}

/**
 * Errori del dominio: i problemi del feed con l'elenco, così Claude li
 * corregge in una volta; gli altri come per le lezioni.
 */
function failure(error: unknown, deps: BookGenerationDeps): Response {
  if (error instanceof ChapterFeedValidationError) {
    return apiError(
      'INVALID_FEED',
      `${SUBJECT} non rispetta le regole: correggi i problemi elencati e salva di nuovo.`,
      {},
      error.issues,
    );
  }
  return domainErrorResponse(error, deps, SUBJECT, NO_BOOK);
}

/**
 * `GET /api/generation/books`: libri con capitoli da elaborare, ognuno con il
 * prossimo capitolo.
 *
 * @param request - Richiesta HTTP (token "genera").
 * @param deps - Servizi.
 * @returns `{ books }`.
 */
export async function handleListBooksToProcess(
  request: Request,
  deps: BookGenerationDeps,
): Promise<Response> {
  const auth = await authorize(request, deps);
  if ('response' in auth) return auth.response;
  await deps.record(auth.userId, 'read', null);
  try {
    return apiOk({ books: await deps.listBooksToProcess(auth.userId) });
  } catch (error) {
    return failure(error, deps);
  }
}

/**
 * `POST /api/generation/books`: crea il libro letto sul PC (`importa_libro`).
 *
 * @param request - Richiesta HTTP (corpo: `createBookRequestSchema`).
 * @param deps - Servizi.
 * @returns `201` se nuovo, `200` se il file c'era già, con `{ bookId }`.
 */
export async function handleCreateBookFromDesktop(
  request: Request,
  deps: BookGenerationDeps,
): Promise<Response> {
  const auth = await authorize(request, deps);
  if ('response' in auth) return auth.response;
  await deps.record(auth.userId, 'save', null);
  const body = await readJsonBody(request, MAX_BOOK_REQUEST_BYTES, 'Il libro ha troppi capitoli.');
  if (body instanceof Response) return body;
  const parsed = createBookRequestSchema.safeParse(body.json);
  if (!parsed.success) {
    return apiError(
      'INVALID_FEED',
      'Il libro non ha la forma attesa.',
      {},
      zodIssues(parsed.error),
    );
  }
  try {
    const result = await deps.createBook(auth.userId, toNewBook(parsed.data));
    return apiOk({ bookId: result.bookId, created: result.created }, result.created ? 201 : 200);
  } catch (error) {
    return failure(error, deps);
  }
}

/**
 * `GET /api/generation/books/:id`: scheda del libro con capitoli, impronta e
 * modalità, per ritrovare il file sul PC e leggere un capitolo.
 *
 * @param request - Richiesta HTTP (token "genera").
 * @param rawId - Id dal percorso.
 * @param deps - Servizi.
 * @returns `{ book }`.
 */
export async function handleGetBookForDesktop(
  request: Request,
  rawId: string,
  deps: BookGenerationDeps,
): Promise<Response> {
  const auth = await authorize(request, deps);
  if ('response' in auth) return auth.response;
  const path = pathFrom(rawId);
  if (!path) return apiError('NOT_FOUND', NO_BOOK);
  await deps.record(auth.userId, 'read', null);
  try {
    return apiOk({ book: await deps.getBook(auth.userId, path.bookId) });
  } catch (error) {
    return failure(error, deps);
  }
}

/**
 * `PUT /api/generation/books/:id/chapters/:position`: salva il feed di un capitolo.
 *
 * @param request - Richiesta HTTP (corpo: `saveChapterFeedRequestSchema`).
 * @param rawId - Id del libro.
 * @param rawPosition - Posizione del capitolo.
 * @param deps - Servizi.
 * @returns `201` con l'avanzamento del libro; `409` se la modalità è cambiata.
 */
export async function handleSaveChapterFeed(
  request: Request,
  rawId: string,
  rawPosition: string,
  deps: BookGenerationDeps,
): Promise<Response> {
  const auth = await authorize(request, deps);
  if ('response' in auth) return auth.response;
  const path = pathFrom(rawId, rawPosition);
  if (!path) return apiError('NOT_FOUND', NO_BOOK);
  await deps.record(auth.userId, 'save', null);
  const body = await readJsonBody(request, MAX_CHAPTER_FEED_BYTES, `${SUBJECT} è troppo grande.`);
  if (body instanceof Response) return body;
  const parsed = saveChapterFeedRequestSchema.safeParse(body.json);
  if (!parsed.success) {
    return apiError(
      'INVALID_FEED',
      `${SUBJECT} non ha la forma attesa.`,
      {},
      zodIssues(parsed.error),
    );
  }
  try {
    const progress = await deps.saveChapterFeed(
      auth.userId,
      path.bookId,
      path.position,
      parsed.data,
    );
    return apiOk({ progress }, 201);
  } catch (error) {
    return failure(error, deps);
  }
}

/**
 * `POST /api/generation/books/:id/chapters/:position/error`: il capitolo non
 * si riesce a elaborare (PDF senza testo, file cambiato); l'app lo mostra.
 *
 * @param request - Richiesta HTTP (corpo: `chapterErrorRequestSchema`).
 * @param rawId - Id del libro.
 * @param rawPosition - Posizione del capitolo.
 * @param deps - Servizi.
 * @returns `201`.
 */
export async function handleReportChapterError(
  request: Request,
  rawId: string,
  rawPosition: string,
  deps: BookGenerationDeps,
): Promise<Response> {
  const auth = await authorize(request, deps);
  if ('response' in auth) return auth.response;
  const path = pathFrom(rawId, rawPosition);
  if (!path) return apiError('NOT_FOUND', NO_BOOK);
  await deps.record(auth.userId, 'save', null);
  const body = await readJsonBody(request, 4096, 'Messaggio troppo lungo.');
  if (body instanceof Response) return body;
  const parsed = chapterErrorRequestSchema.safeParse(body.json);
  if (!parsed.success) {
    return apiError(
      'INVALID_FEED',
      'Il messaggio non ha la forma attesa.',
      {},
      zodIssues(parsed.error),
    );
  }
  try {
    await deps.reportChapterError(auth.userId, path.bookId, path.position, parsed.data.error);
    return apiOk({ saved: true }, 201);
  } catch (error) {
    return failure(error, deps);
  }
}

/**
 * `PUT /api/generation/books/:id/cover`: `importa_libro` invia la copertina
 * presa dalla prima pagina del PDF o dall'EPUB, ridisegnata in JPEG sul PC.
 *
 * @param request - Richiesta HTTP (corpo: byte `image/jpeg`).
 * @param rawId - Id dal percorso.
 * @param deps - Servizi.
 * @returns `{ saved: true }`.
 */
export async function handlePutCoverFromDesktop(
  request: Request,
  rawId: string,
  deps: BookGenerationDeps,
): Promise<Response> {
  const auth = await authorize(request, deps);
  if ('response' in auth) return auth.response;
  const path = pathFrom(rawId);
  if (!path) return apiError('NOT_FOUND', NO_BOOK);
  await deps.record(auth.userId, 'save', null);
  const data = await readCover(request);
  if (data instanceof Response) return data;
  try {
    await deps.saveCover(auth.userId, path.bookId, data);
    return apiOk({ saved: true });
  } catch (error) {
    return failure(error, deps);
  }
}

/**
 * `GET /api/generation/books/:id/file/:part`: una parte da 4 MB del file del
 * libro (ADR 0027), per `leggi_capitolo` quando il file non è sul PC (libro
 * aggiunto dal telefono). Solo se l'app ha caricato il file per intero.
 *
 * @param request - Richiesta HTTP (token "genera").
 * @param rawId - Id del libro.
 * @param rawPart - Indice della parte.
 * @param deps - Servizi.
 * @returns I byte della parte, oppure `404` se il file non è sul server.
 */
export async function handleGetFilePartForDesktop(
  request: Request,
  rawId: string,
  rawPart: string,
  deps: BookGenerationDeps,
): Promise<Response> {
  const auth = await authorize(request, deps);
  if ('response' in auth) return auth.response;
  const path = pathFrom(rawId);
  const part = z.coerce.number().int().min(0).max(12).safeParse(rawPart);
  if (!path || !part.success) return apiError('NOT_FOUND', NO_BOOK);
  await deps.record(auth.userId, 'read', null);
  try {
    const data = await deps.readFilePart(auth.userId, path.bookId, part.data);
    return new Response(data.slice().buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return failure(error, deps);
  }
}
