import { and, asc, count, desc, eq, ne, sql } from 'drizzle-orm';
import type { UserId } from '@epicfeed/shared';
import { bookChapters, bookCovers, bookFileParts, books, withUserRls } from '@epicfeed/db';
import type { Database } from '@epicfeed/db';
import type {
  BookFormat,
  BookMode,
  ChapterStatus,
  ClipLength,
  StoredChapter,
} from '../domain/book.js';
import type { ChapterFeedDraft } from '../domain/chapter-feed.js';
import type {
  BookChanges,
  BookCover,
  BookRepository,
  NewBook,
  StoredBook,
  StoredChapterFeed,
} from '../application/books.js';

/**
 * Libri su Postgres (porta `BookRepository`, ADR 0022). Le letture passano
 * dalla RLS dello studente; le scritture usano la connessione del server e
 * sono sempre filtrate per lo studente.
 */
export class DrizzleBookRepository implements BookRepository {
  /** @param db - Database. */
  constructor(private readonly db: Database) {}

  /** {@inheritDoc BookRepository.count} */
  async count(userId: UserId): Promise<number> {
    const [row] = await withUserRls(this.db, userId, (tx) =>
      tx.select({ total: count() }).from(books),
    );
    return row?.total ?? 0;
  }

  /** {@inheritDoc BookRepository.findByFingerprint} */
  async findByFingerprint(userId: UserId, fingerprint: string): Promise<StoredBook | null> {
    const [row] = await withUserRls(this.db, userId, (tx) =>
      tx.select().from(books).where(eq(books.fingerprint, fingerprint)),
    );
    return row ? toBook(row) : null;
  }

  /** {@inheritDoc BookRepository.insert} */
  async insert(userId: UserId, book: NewBook): Promise<string> {
    return this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(books)
        .values({
          userId,
          title: book.title,
          author: book.author ?? null,
          format: book.format,
          mode: book.mode,
          clipLength: book.clipLength,
          language: book.language,
          pageCount: book.pageCount ?? null,
          fileBytes: book.fileBytes,
          fingerprint: book.fingerprint,
        })
        .returning({ id: books.id });
      if (!created) throw new Error('Libro non creato');
      await tx.insert(bookChapters).values(
        book.chapters.map((chapter) => ({
          bookId: created.id,
          userId,
          position: chapter.position,
          title: chapter.title,
          pageStart: chapter.pageStart ?? null,
          pageEnd: chapter.pageEnd ?? null,
          href: chapter.href ?? null,
          included: chapter.included,
        })),
      );
      return created.id;
    });
  }

  /** {@inheritDoc BookRepository.list} */
  async list(userId: UserId) {
    const rows = await withUserRls(this.db, userId, async (tx) => {
      const bookRows = await tx.select().from(books).orderBy(desc(books.createdAt), desc(books.id));
      const chapterRows = await tx
        .select({
          bookId: bookChapters.bookId,
          included: bookChapters.included,
          status: bookChapters.status,
        })
        .from(bookChapters);
      return { bookRows, chapterRows };
    });
    return rows.bookRows.map((row) => ({
      book: toBook(row),
      chapters: rows.chapterRows
        .filter((chapter) => chapter.bookId === row.id)
        .map((chapter) => ({
          included: chapter.included,
          status: chapter.status as ChapterStatus,
        })),
    }));
  }

  /** {@inheritDoc BookRepository.load} */
  async load(userId: UserId, bookId: string) {
    const loaded = await withUserRls(this.db, userId, async (tx) => {
      const [book] = await tx.select().from(books).where(eq(books.id, bookId));
      if (!book) return null;
      const chapters = await tx
        .select({
          id: bookChapters.id,
          position: bookChapters.position,
          title: bookChapters.title,
          pageStart: bookChapters.pageStart,
          pageEnd: bookChapters.pageEnd,
          href: bookChapters.href,
          included: bookChapters.included,
          status: bookChapters.status,
        })
        .from(bookChapters)
        .where(eq(bookChapters.bookId, bookId))
        .orderBy(asc(bookChapters.position));
      return { book, chapters };
    });
    if (!loaded) return null;
    return { book: toBook(loaded.book), chapters: loaded.chapters.map(toChapter) };
  }

  /** {@inheritDoc BookRepository.update} */
  async update(
    userId: UserId,
    bookId: string,
    changes: BookChanges & { readonly resetChapters: boolean },
    at: Date,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(books)
        .set({
          ...(changes.title === undefined ? {} : { title: changes.title }),
          ...(changes.mode === undefined ? {} : { mode: changes.mode }),
          ...(changes.clipLength === undefined ? {} : { clipLength: changes.clipLength }),
          updatedAt: at,
        })
        .where(and(eq(books.id, bookId), eq(books.userId, userId)));
      const own = and(eq(bookChapters.bookId, bookId), eq(bookChapters.userId, userId));
      if (changes.includedPositions !== undefined) {
        const included = new Set(changes.includedPositions);
        const rows = await tx
          .select({ id: bookChapters.id, position: bookChapters.position })
          .from(bookChapters)
          .where(own);
        for (const row of rows) {
          await tx
            .update(bookChapters)
            .set({ included: included.has(row.position) })
            .where(eq(bookChapters.id, row.id));
        }
      }
      if (changes.resetChapters) {
        await tx
          .update(bookChapters)
          .set({
            status: 'pending',
            feed: null,
            promptVersion: null,
            generatedAt: null,
            error: null,
          })
          .where(own);
      }
    });
  }

  /** {@inheritDoc BookRepository.delete} */
  async delete(userId: UserId, bookId: string): Promise<boolean> {
    const rows = await this.db
      .delete(books)
      .where(and(eq(books.id, bookId), eq(books.userId, userId)))
      .returning({ id: books.id });
    return rows.length > 0;
  }

  /** {@inheritDoc BookRepository.saveCover} */
  async saveCover(userId: UserId, bookId: string, data: Uint8Array, at: Date): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const updated = await tx
        .update(books)
        .set({ coverPath: `${userId}/${bookId.toLowerCase()}.jpg`, updatedAt: at })
        .where(and(eq(books.id, bookId), eq(books.userId, userId)))
        .returning({ id: books.id });
      if (updated.length === 0) return false;
      await tx
        .insert(bookCovers)
        .values({ bookId, userId, data, updatedAt: at })
        .onConflictDoUpdate({ target: bookCovers.bookId, set: { data, updatedAt: at } });
      return true;
    });
  }

  /** {@inheritDoc BookRepository.loadCover} */
  async loadCover(userId: UserId, bookId: string): Promise<BookCover | null> {
    const [row] = await withUserRls(this.db, userId, (tx) =>
      tx
        .select({ data: bookCovers.data, updatedAt: bookCovers.updatedAt })
        .from(bookCovers)
        .where(and(eq(bookCovers.bookId, bookId), eq(bookCovers.userId, userId))),
    );
    return row ? { data: new Uint8Array(row.data), updatedAt: row.updatedAt.toISOString() } : null;
  }

  /** {@inheritDoc BookRepository.loadChapterFeed} */
  async loadChapterFeed(
    userId: UserId,
    bookId: string,
    position: number,
  ): Promise<StoredChapterFeed | null> {
    const [row] = await withUserRls(this.db, userId, (tx) =>
      tx
        .select({
          title: bookChapters.title,
          status: bookChapters.status,
          feed: bookChapters.feed,
          promptVersion: bookChapters.promptVersion,
          generatedAt: bookChapters.generatedAt,
        })
        .from(bookChapters)
        .where(and(eq(bookChapters.bookId, bookId), eq(bookChapters.position, position))),
    );
    if (row?.status !== 'ready' || row.feed === null) return null;
    // Il feed è stato validato prima del salvataggio (SaveChapterFeed).
    const feed = row.feed as ChapterFeedDraft & { mode: BookMode };
    return {
      bookId,
      position,
      title: row.title,
      mode: feed.mode,
      promptVersion: row.promptVersion ?? '',
      generatedAt: row.generatedAt?.toISOString() ?? '',
      feed,
    };
  }

  /** {@inheritDoc BookRepository.saveChapterFeed} */
  async saveChapterFeed(
    userId: UserId,
    bookId: string,
    position: number,
    data: { mode: BookMode; promptVersion: string; feed: ChapterFeedDraft; at: Date },
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      // Blocca il libro: un cambio di modalità in parallelo aspetta.
      const [book] = await tx
        .select({ mode: books.mode })
        .from(books)
        .where(and(eq(books.id, bookId), eq(books.userId, userId)))
        .for('update');
      if (book?.mode !== data.mode) return false;
      const rows = await tx
        .update(bookChapters)
        .set({
          status: 'ready',
          feed: { ...data.feed, mode: data.mode },
          promptVersion: data.promptVersion,
          generatedAt: data.at,
          error: null,
        })
        .where(
          and(
            eq(bookChapters.bookId, bookId),
            eq(bookChapters.userId, userId),
            eq(bookChapters.position, position),
          ),
        )
        .returning({ id: bookChapters.id });
      return rows.length > 0;
    });
  }

  /** {@inheritDoc BookRepository.saveFilePart} */
  async saveFilePart(
    userId: UserId,
    bookId: string,
    part: number,
    data: Uint8Array,
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      // Ogni parte nuova rende la copia incompleta finché l'app non la chiude.
      const updated = await tx
        .update(books)
        .set({ fileUploadedAt: null })
        .where(and(eq(books.id, bookId), eq(books.userId, userId)))
        .returning({ id: books.id });
      if (updated.length === 0) return false;
      if (part === 0) {
        // Si ricomincia: via le parti di un caricamento precedente.
        await tx
          .delete(bookFileParts)
          .where(and(eq(bookFileParts.bookId, bookId), eq(bookFileParts.userId, userId)));
      }
      await tx
        .insert(bookFileParts)
        .values({ bookId, userId, part, data })
        .onConflictDoUpdate({ target: [bookFileParts.bookId, bookFileParts.part], set: { data } });
      return true;
    });
  }

  /** {@inheritDoc BookRepository.completeFile} */
  async completeFile(
    userId: UserId,
    bookId: string,
    expected: { parts: number; bytes: number },
    at: Date,
  ): Promise<'ok' | 'incomplete' | 'not-found'> {
    return this.db.transaction(async (tx) => {
      const [book] = await tx
        .select({ id: books.id })
        .from(books)
        .where(and(eq(books.id, bookId), eq(books.userId, userId)))
        .for('update');
      if (!book) return 'not-found';
      const [stored] = await tx
        .select({
          parts: count(),
          bytes: sql<string>`coalesce(sum(octet_length(${bookFileParts.data})), 0)`,
        })
        .from(bookFileParts)
        .where(and(eq(bookFileParts.bookId, bookId), eq(bookFileParts.userId, userId)));
      if (stored?.parts !== expected.parts || Number(stored.bytes) !== expected.bytes) {
        return 'incomplete';
      }
      await tx.update(books).set({ fileUploadedAt: at }).where(eq(books.id, bookId));
      return 'ok';
    });
  }

  /** {@inheritDoc BookRepository.loadFilePart} */
  async loadFilePart(userId: UserId, bookId: string, part: number): Promise<Uint8Array | null> {
    const [row] = await withUserRls(this.db, userId, (tx) =>
      tx
        .select({ data: bookFileParts.data })
        .from(bookFileParts)
        .innerJoin(books, eq(books.id, bookFileParts.bookId))
        .where(
          and(
            eq(bookFileParts.bookId, bookId),
            eq(bookFileParts.part, part),
            // Solo una copia chiusa: mai un file a metà caricamento.
            sql`${books.fileUploadedAt} is not null`,
          ),
        ),
    );
    return row ? new Uint8Array(row.data) : null;
  }

  /** {@inheritDoc BookRepository.deleteFile} */
  async deleteFile(userId: UserId, bookId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .delete(bookFileParts)
        .where(and(eq(bookFileParts.bookId, bookId), eq(bookFileParts.userId, userId)));
      await tx
        .update(books)
        .set({ fileUploadedAt: null })
        .where(and(eq(books.id, bookId), eq(books.userId, userId)));
    });
  }

  /** {@inheritDoc BookRepository.markChapter} */
  async markChapter(
    userId: UserId,
    bookId: string,
    position: number,
    status: ChapterStatus,
    error: string | null,
  ): Promise<void> {
    await this.db
      .update(bookChapters)
      .set({ status, error })
      .where(
        and(
          eq(bookChapters.bookId, bookId),
          eq(bookChapters.userId, userId),
          eq(bookChapters.position, position),
          // Un capitolo pronto non torna indietro per un errore tardivo.
          status === 'error' ? ne(bookChapters.status, 'ready') : undefined,
        ),
      );
  }
}

type BookRow = typeof books.$inferSelect;

/** Riga di `books` → libro del dominio (i vincoli della tabella garantiscono i valori). */
function toBook(row: BookRow): StoredBook {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    format: row.format as BookFormat,
    mode: row.mode as BookMode,
    clipLength: row.clipLength as ClipLength,
    language: row.language,
    pageCount: row.pageCount,
    fileBytes: row.fileBytes,
    fingerprint: row.fingerprint,
    coverPath: row.coverPath,
    fileOnServer: row.fileUploadedAt !== null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Riga di `book_chapters` → capitolo del dominio, senza i campi assenti. */
function toChapter(row: {
  id: string;
  position: number;
  title: string;
  pageStart: number | null;
  pageEnd: number | null;
  href: string | null;
  included: boolean;
  status: string;
}): StoredChapter {
  return {
    id: row.id,
    position: row.position,
    title: row.title,
    ...(row.pageStart === null ? {} : { pageStart: row.pageStart }),
    ...(row.pageEnd === null ? {} : { pageEnd: row.pageEnd }),
    ...(row.href === null ? {} : { href: row.href }),
    included: row.included,
    status: row.status as ChapterStatus,
  };
}
