import type { KeyValueStore } from '../feed/storage';
import { defaultStore } from '../feed/storage';
import type { FetchLike } from './library-client';
import { getBook, getChapter, readCachedChapter } from './library-client';
import type { ChapterFeed } from './reader-model';
import type { BookReviewSource } from './review-catalog';

/**
 * Scarica quanto serve al Ripasso dei libri: la scheda di ogni libro
 * studiato e il feed dei suoi capitoli pronti. Un capitolo già sul
 * dispositivo non si riscarica (il lettore tiene la copia aggiornata), così
 * aprire il Ripasso costa poche richieste. Un libro cancellato o
 * irraggiungibile resta fuori, senza fermare gli altri.
 *
 * @param bookIds - Libri studiati.
 * @param fetchFn - Fetch del browser.
 * @param store - Spazio dei dati con le copie dei capitoli.
 * @returns I libri con i capitoli, nell'ordine ricevuto.
 */
export async function loadBookReviewSources(
  bookIds: readonly string[],
  fetchFn?: FetchLike,
  store: KeyValueStore | null = defaultStore(),
): Promise<BookReviewSource[]> {
  const sources = await Promise.all(
    bookIds.map(async (bookId): Promise<BookReviewSource | null> => {
      const result = await getBook(bookId, fetchFn, store);
      if (result.status !== 'ok' || result.value.mode !== 'study') return null;
      const book = result.value;
      const ready = book.chapters.filter(
        (chapter) => chapter.included && chapter.status === 'ready',
      );
      const chapters: ChapterFeed[] = [];
      // Pochi capitoli alla volta: un libro lungo non apre decine di richieste insieme.
      for (let start = 0; start < ready.length; start += 4) {
        const batch = await Promise.all(
          ready.slice(start, start + 4).map(async (chapter) => {
            const cached = readCachedChapter(book.id, chapter.position, store);
            // Una copia di prima di un cambio di modalità non vale più.
            if (cached?.feed.mode === book.mode) return cached;
            const loaded = await getChapter(book.id, chapter.position, fetchFn, store);
            return loaded.status === 'ok' ? loaded.value.chapter : null;
          }),
        );
        for (const chapter of batch) if (chapter?.feed.mode === 'study') chapters.push(chapter);
      }
      return { book: { id: book.id, title: book.title }, chapters };
    }),
  );
  return sources.filter((source): source is BookReviewSource => source !== null);
}
