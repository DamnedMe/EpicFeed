import type { BookDetail, BookMode, BookSummary, ClipLength } from '@epicfeed/library';
import { bookResponseSchema, booksResponseSchema } from '@epicfeed/library';
import * as z from 'zod';
import type { InspectedBook } from './book-inspector';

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
 * @returns Il libro.
 */
export async function getBook(
  bookId: string,
  fetchFn: FetchLike = browserFetch,
): Promise<LibraryResult<BookDetail>> {
  const result = await call(
    `/api/books/${encodeURIComponent(bookId)}`,
    { headers: { accept: 'application/json' } },
    bookResponseSchema,
    'Non riesco ad aprire il libro: riprova.',
    fetchFn,
  );
  return result.status === 'ok' ? { status: 'ok', value: result.value.book as BookDetail } : result;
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
