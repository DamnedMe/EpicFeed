import type { BookDetail, BookMode, BookSummary, ClipLength } from '@epicfeed/library';
import {
  SERVER_FILE_LIMITS,
  bookDetailSchema,
  bookResponseSchema,
  booksResponseSchema,
  chapterFeedResponseSchema,
  fileCompletedResponseSchema,
  filePartCount,
  filePartSavedResponseSchema,
  fitsOnServer,
} from '@epicfeed/library';
import * as z from 'zod';
import type { KeyValueStore } from '../feed/storage';
import { defaultStore, readValue, writeValue } from '../feed/storage';
import type { InspectedBook } from './book-inspector';
import type { ChapterFeed } from './reader-model';
import { READING_KEYS } from './reading-state';

/**
 * Libri dal browser (ADR 0022): libreria, creazione dal foglio *Nuovo libro*,
 * copertina, modifica e cancellazione. Ogni funzione restituisce un esito con
 * il messaggio per lo studente invece di lanciare eccezioni.
 */

/** Fetch sostituibile nei test. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Esito di una chiamata. */
export type LibraryResult<T> =
  | { readonly status: 'ok'; readonly value: T }
  | { readonly status: 'failed'; readonly message: string };

const errorSchema = z.object({ error: z.object({ message: z.string() }) });
const createdSchema = z.object({ bookId: z.uuid() });
const OFFLINE = 'Nessuna connessione: riprova quando sei online.';
const UNEXPECTED = 'Risposta inattesa del server: riprova.';

const browserFetch: FetchLike = (url, init) => fetch(url, init);

/** Chiama l'API e valida la risposta; gli errori diventano messaggi. */
async function call<T>(
  url: string,
  init: RequestInit,
  schema: z.ZodType<T>,
  fallback: string,
  fetchFn: FetchLike,
): Promise<LibraryResult<T>> {
  let response: Response;
  try {
    response = await fetchFn(url, init);
  } catch {
    return { status: 'failed', message: OFFLINE };
  }
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = errorSchema.safeParse(json);
    return { status: 'failed', message: parsed.success ? parsed.data.error.message : fallback };
  }
  const parsed = schema.safeParse(json);
  return parsed.success
    ? { status: 'ok', value: parsed.data }
    : { status: 'failed', message: UNEXPECTED };
}

/**
 * La libreria, dal libro più recente.
 *
 * @param fetchFn - Fetch del browser.
 * @returns I libri con l'avanzamento.
 */
export async function listBooks(
  fetchFn: FetchLike = browserFetch,
): Promise<LibraryResult<BookSummary[]>> {
  const result = await call(
    '/api/books',
    { headers: { accept: 'application/json' } },
    booksResponseSchema,
    'Non riesco a caricare i tuoi libri: riprova.',
    fetchFn,
  );
  return result.status === 'ok' ? { status: 'ok', value: result.value.books } : result;
}

/**
 * Un libro con i capitoli.
 *
 * @param bookId - Libro.
 * @param fetchFn - Fetch del browser.
 * @param store - Spazio dei dati (copia per aprirlo senza rete).
 * @returns Il libro, o la copia salvata se la rete manca.
 */
export async function getBook(
  bookId: string,
  fetchFn: FetchLike = browserFetch,
  store: KeyValueStore | null = defaultStore(),
): Promise<LibraryResult<BookDetail>> {
  const result = await call(
    `/api/books/${encodeURIComponent(bookId)}`,
    { headers: { accept: 'application/json' } },
    bookResponseSchema,
    'Non riesco ad aprire il libro: riprova.',
    fetchFn,
  );
  if (result.status === 'ok') {
    const book = result.value.book as BookDetail;
    writeValue(READING_KEYS.book(bookId), book, store);
    return { status: 'ok', value: book };
  }
  // Senza rete si apre la copia della scheda, così i capitoli salvati restano leggibili.
  const cached =
    result.message === OFFLINE
      ? readValue(READING_KEYS.book(bookId), bookDetailSchema.nullable(), null, store)
      : null;
  return cached ? { status: 'ok', value: cached as BookDetail } : result;
}

/** Scelte del foglio *Nuovo libro*. */
export interface NewBookChoices {
  readonly mode: BookMode;
  readonly clipLength: ClipLength;
  /** Posizioni dei capitoli inclusi nel feed. */
  readonly included: ReadonlySet<number>;
}

/**
 * Crea il libro e, se c'è, ne salva la copertina. Una copertina che non si
 * salva non ferma la creazione: resta quella tipografica.
 *
 * @param book - Libro letto dal file.
 * @param choices - Modalità, lunghezza e capitoli inclusi.
 * @param fetchFn - Fetch del browser.
 * @returns L'id del libro.
 */
export async function createBook(
  book: InspectedBook,
  choices: NewBookChoices,
  fetchFn: FetchLike = browserFetch,
): Promise<LibraryResult<string>> {
  const result = await call(
    '/api/books',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: book.title,
        ...(book.author ? { author: book.author } : {}),
        format: book.format,
        mode: choices.mode,
        clipLength: choices.clipLength,
        language: book.language,
        ...(book.pageCount === null ? {} : { pageCount: book.pageCount }),
        fileBytes: book.fileBytes,
        fingerprint: book.fingerprint,
        chapters: book.chapters.map((chapter) => ({
          ...chapter,
          included: choices.included.has(chapter.position),
        })),
      }),
    },
    createdSchema,
    'Non sono riuscito ad aggiungere il libro: riprova.',
    fetchFn,
  );
  if (result.status !== 'ok') return result;
  if (book.cover) await uploadCover(result.value.bookId, book.cover, fetchFn);
  return { status: 'ok', value: result.value.bookId };
}

/**
 * Salva o sostituisce la copertina (JPEG già ridisegnato).
 *
 * @param bookId - Libro.
 * @param jpeg - Immagine.
 * @param fetchFn - Fetch del browser.
 * @returns L'esito.
 */
export async function uploadCover(
  bookId: string,
  jpeg: Blob,
  fetchFn: FetchLike = browserFetch,
): Promise<LibraryResult<true>> {
  const result = await call(
    `/api/books/${encodeURIComponent(bookId)}/cover`,
    { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: jpeg },
    z.object({ saved: z.literal(true) }),
    'Non sono riuscito a salvare la copertina: riprova.',
    fetchFn,
  );
  return result.status === 'ok' ? { status: 'ok', value: true } : result;
}

/**
 * Carica il file del libro sul server (ADR 0027), una parte da 4 MB alla
 * volta, poi chiude il caricamento. Serve a Claude Desktop quando il file non
 * è sul PC (libro aggiunto dal telefono); il server lo cancella quando tutti i
 * capitoli sono pronti. Ogni parte si ritenta una volta se la rete cade.
 *
 * @param bookId - Libro già creato.
 * @param file - Il file scelto dallo studente (stesso contenuto del libro).
 * @param onProgress - Avanzamento da 0 a 1, dopo ogni parte.
 * @param fetchFn - Fetch del browser.
 * @returns L'esito.
 */
export async function uploadBookFile(
  bookId: string,
  file: Blob,
  onProgress: (done: number) => void = () => undefined,
  fetchFn: FetchLike = browserFetch,
): Promise<LibraryResult<true>> {
  if (!fitsOnServer(file.size)) {
    return {
      status: 'failed',
      message: 'Il file supera 50 MB: aggiungilo dal PC con Claude Desktop.',
    };
  }
  const base = `/api/books/${encodeURIComponent(bookId)}/file`;
  const parts = filePartCount(file.size);
  for (let part = 0; part < parts; part += 1) {
    const start = part * SERVER_FILE_LIMITS.partBytes;
    const body = file.slice(start, start + SERVER_FILE_LIMITS.partBytes);
    const send = () =>
      call(
        `${base}/${String(part)}`,
        { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body },
        filePartSavedResponseSchema,
        'Non sono riuscito a caricare il file: riprova.',
        fetchFn,
      );
    let result = await send();
    if (result.status === 'failed' && result.message === OFFLINE) result = await send();
    if (result.status === 'failed') return result;
    onProgress((part + 1) / parts);
  }
  const closed = await call(
    base,
    { method: 'POST' },
    fileCompletedResponseSchema,
    'Non sono riuscito a caricare il file: riprova.',
    fetchFn,
  );
  return closed.status === 'ok' ? { status: 'ok', value: true } : closed;
}

/** Modifiche alla scheda del libro. */
export interface BookUpdate {
  readonly title?: string;
  readonly mode?: BookMode;
  readonly clipLength?: ClipLength;
  readonly includedPositions?: readonly number[];
}

/**
 * Modifica il libro. Cambiare modalità lo rimette in coda per Claude Desktop.
 *
 * @param bookId - Libro.
 * @param changes - Modifiche.
 * @param fetchFn - Fetch del browser.
 * @returns Il libro aggiornato.
 */
export async function updateBook(
  bookId: string,
  changes: BookUpdate,
  fetchFn: FetchLike = browserFetch,
): Promise<LibraryResult<BookDetail>> {
  const result = await call(
    `/api/books/${encodeURIComponent(bookId)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(changes),
    },
    bookResponseSchema,
    'Non sono riuscito a salvare la modifica: riprova.',
    fetchFn,
  );
  return result.status === 'ok' ? { status: 'ok', value: result.value.book as BookDetail } : result;
}

/**
 * Cancella il libro con i capitoli, il feed e la copertina.
 *
 * @param bookId - Libro.
 * @param fetchFn - Fetch del browser.
 * @returns L'esito.
 */
export async function deleteBook(
  bookId: string,
  fetchFn: FetchLike = browserFetch,
): Promise<LibraryResult<true>> {
  const result = await call(
    `/api/books/${encodeURIComponent(bookId)}`,
    { method: 'DELETE' },
    z.unknown(),
    'Non sono riuscito a cancellare il libro: riprova.',
    fetchFn,
  );
  return result.status === 'ok' ? { status: 'ok', value: true } : result;
}

/**
 * Indirizzo della copertina, con la data del libro così il browser la
 * riscarica solo quando cambia.
 *
 * @param book - Libro.
 * @returns L'indirizzo, oppure `null` se il libro non ha copertina.
 */
export function coverUrl(book: Pick<BookSummary, 'id' | 'coverPath' | 'updatedAt'>): string | null {
  return book.coverPath
    ? `/api/books/${encodeURIComponent(book.id)}/cover?v=${encodeURIComponent(book.updatedAt)}`
    : null;
}

const chapterSchema = chapterFeedResponseSchema.shape.chapter;

/**
 * Copia del feed di un capitolo salvata sul dispositivo, per riaprirlo
 * subito e senza rete.
 *
 * @param bookId - Libro.
 * @param position - Capitolo.
 * @param store - Spazio dei dati.
 * @returns Il capitolo, oppure `null`.
 */
export function readCachedChapter(
  bookId: string,
  position: number,
  store: KeyValueStore | null = defaultStore(),
): ChapterFeed | null {
  return readValue(READING_KEYS.chapter(bookId, position), chapterSchema.nullable(), null, store);
}

/**
 * Il feed di un capitolo pronto. Se arriva lo salva sul dispositivo; se la
 * rete manca restituisce la copia, quando c'è.
 *
 * @param bookId - Libro.
 * @param position - Capitolo.
 * @param fetchFn - Fetch del browser.
 * @param store - Spazio dei dati.
 * @returns Il capitolo e se viene dalla copia.
 */
export async function getChapter(
  bookId: string,
  position: number,
  fetchFn: FetchLike = browserFetch,
  store: KeyValueStore | null = defaultStore(),
): Promise<LibraryResult<{ chapter: ChapterFeed; offline: boolean }>> {
  const result = await call(
    `/api/books/${encodeURIComponent(bookId)}/chapters/${String(position)}`,
    { headers: { accept: 'application/json' } },
    chapterFeedResponseSchema,
    'Non riesco ad aprire il capitolo: riprova.',
    fetchFn,
  );
  if (result.status === 'ok') {
    writeValue(READING_KEYS.chapter(bookId, position), result.value.chapter, store);
    return { status: 'ok', value: { chapter: result.value.chapter, offline: false } };
  }
  const cached = result.message === OFFLINE ? readCachedChapter(bookId, position, store) : null;
  return cached ? { status: 'ok', value: { chapter: cached, offline: true } } : result;
}
