import type { BookProgress, BookSummary } from '@epicfeed/library';

/**
 * Testi della libreria (ADR 0022), puri per provarli senza il DOM: riga sotto
 * la copertina, dettagli del file e richiesta da fare a Claude Desktop.
 */

/** Frase da scrivere in Claude Desktop per elaborare i libri. */
export const PROCESS_PROMPT = 'elabora i miei libri di EpicFeed';

/**
 * Riga sotto la copertina: a che punto è l'elaborazione.
 *
 * @param progress - Avanzamento dei capitoli inclusi.
 * @returns Il testo.
 */
export function progressCaption(progress: BookProgress): string {
  const { ready, total, failed } = progress;
  if (total > 0 && ready === total) return 'pronto';
  if (failed > 0) return `cap. ${String(ready)} di ${String(total)} · ${String(failed)} da rifare`;
  if (ready === 0) return 'nuovo · da elaborare';
  return `cap. ${String(ready)} di ${String(total)}`;
}

/**
 * Formato e pagine, come sulle copertine del mockup («PDF · 312 P.»).
 *
 * @param book - Libro.
 * @returns Il testo.
 */
export function fileDetail(book: Pick<BookSummary, 'format' | 'pageCount'>): string {
  return book.pageCount === null
    ? book.format.toUpperCase()
    : `${book.format.toUpperCase()} · ${String(book.pageCount)} P.`;
}

/**
 * Libri con capitoli ancora da elaborare in Claude Desktop.
 *
 * @param books - Libreria.
 * @returns Quanti sono.
 */
export function booksWaiting(books: readonly Pick<BookSummary, 'progress'>[]): number {
  return books.filter((book) => book.progress.ready < book.progress.total).length;
}

/**
 * Dimensione leggibile di un file.
 *
 * @param bytes - Byte.
 * @returns Es. «4,2 MB».
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('it-IT', { maximumFractionDigits: 1 })} MB`;
}
