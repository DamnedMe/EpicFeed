import 'server-only';
import { getServices } from '@/server/container';
import { generationAccessDeps } from '@/server/generation-deps';
import type { BookGenerationDeps } from './book-generation-handler';

/**
 * Collega gli handler dei libri per Claude Desktop ai servizi reali.
 *
 * @returns Le dipendenze degli handler.
 */
export function bookGenerationDeps(): BookGenerationDeps {
  const services = getServices();
  return {
    ...generationAccessDeps(),
    createBook: (userId, book) => services.createBook.execute(userId, book),
    listBooksToProcess: (userId) => services.listBooksToProcess.execute(userId),
    getBook: (userId, bookId) => services.getBook.execute(userId, bookId),
    saveChapterFeed: (userId, bookId, position, input) =>
      services.saveChapterFeed.execute(userId, bookId, position, input),
    reportChapterError: (userId, bookId, position, error) =>
      services.reportChapterError.execute(userId, bookId, position, error),
    saveCover: (userId, bookId, data) => services.saveBookCover.execute(userId, bookId, data),
    readFilePart: (userId, bookId, part) => services.readBookFilePart.execute(userId, bookId, part),
  };
}
