import 'server-only';
import { getCurrentUser } from '@/server/auth';
import { getServices } from '@/server/container';
import type { BooksHandlerDeps } from './books-handler';

/**
 * Collega gli handler dei libri della web app ai servizi reali.
 *
 * @returns Le dipendenze degli handler.
 */
export function booksDeps(): BooksHandlerDeps {
  const services = getServices();
  return {
    currentUserId: async () => {
      const user = await getCurrentUser();
      // Chi non ha ancora impostato la password non è ancora entrato del tutto.
      return user?.hasPassword ? user.id : null;
    },
    listBooks: (userId) => services.listBooks.execute(userId),
    createBook: (userId, book) => services.createBook.execute(userId, book),
    getBook: (userId, bookId) => services.getBook.execute(userId, bookId),
    updateBook: (userId, bookId, changes) => services.updateBook.execute(userId, bookId, changes),
    deleteBook: (userId, bookId) => services.deleteBook.execute(userId, bookId),
    getChapterFeed: (userId, bookId, position) =>
      services.getChapterFeed.execute(userId, bookId, position),
    saveCover: (userId, bookId, data) => services.saveBookCover.execute(userId, bookId, data),
    getCover: (userId, bookId) => services.getBookCover.execute(userId, bookId),
    saveFilePart: (userId, bookId, part, data) =>
      services.uploadBookFilePart.execute(userId, bookId, part, data),
    completeFile: (userId, bookId) => services.completeBookFile.execute(userId, bookId),
    logError: (error) => {
      console.error('Libri non disponibili', error instanceof Error ? error.message : typeof error);
    },
  };
}
