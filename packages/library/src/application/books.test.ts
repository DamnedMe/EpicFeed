import type { UserId } from '@epicfeed/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { StoredChapter } from '../domain/book.js';
import { BOOK_LIMITS } from '../domain/book.js';
import { COVER_MAX_BYTES } from '../domain/cover.js';
import { readFeed, studyFeed } from '../testing.js';
import type {
  BookChanges,
  BookCover,
  BookRepository,
  NewBook,
  StoredBook,
  StoredChapterFeed,
} from './books.js';
import {
  ChapterFeedValidationError,
  CompleteBookFile,
  CreateBook,
  DeleteBook,
  GetBook,
  GetBookCover,
  GetChapterFeed,
  ListBooks,
  ListBooksToProcess,
  ReadBookFilePart,
  ReportChapterError,
  SaveBookCover,
  SaveChapterFeed,
  UpdateBook,
  UploadBookFilePart,
} from './books.js';

const anna = 'anna' as UserId;
const clock = { now: () => new Date('2026-11-29T12:00:00Z') };

interface Row {
  owner: UserId;
  book: StoredBook;
  chapters: StoredChapter[];
  feeds: Map<number, StoredChapterFeed>;
  cover?: BookCover;
  fileParts: Map<number, Uint8Array>;
}

/** Repository in memoria con le stesse garanzie di quello Drizzle. */
class MemoryBooks implements BookRepository {
  readonly rows: Row[] = [];
  private next = 0;
  extraBooks = 0;

  private own(userId: UserId, bookId: string): Row | undefined {
    return this.rows.find((row) => row.owner === userId && row.book.id === bookId);
  }

  count(userId: UserId): Promise<number> {
    return Promise.resolve(
      this.rows.filter((row) => row.owner === userId).length + this.extraBooks,
    );
  }

  findByFingerprint(userId: UserId, fingerprint: string): Promise<StoredBook | null> {
    const row = this.rows.find(
      (item) => item.owner === userId && item.book.fingerprint === fingerprint,
    );
    return Promise.resolve(row?.book ?? null);
  }

  insert(userId: UserId, book: NewBook): Promise<string> {
    const id = `book-${String(++this.next)}`;
    this.rows.unshift({
      owner: userId,
      book: {
        id,
        title: book.title,
        author: book.author ?? null,
        format: book.format,
        mode: book.mode,
        clipLength: book.clipLength,
        language: book.language,
        pageCount: book.pageCount ?? null,
        fileBytes: book.fileBytes,
        fingerprint: book.fingerprint,
        coverPath: null,
        fileOnServer: false,
        createdAt: 'x',
        updatedAt: 'x',
      },
      chapters: book.chapters.map((chapter) => ({
        ...chapter,
        id: `${id}-${String(chapter.position)}`,
        status: 'pending',
      })),
      feeds: new Map(),
      fileParts: new Map(),
    });
    return Promise.resolve(id);
  }

  list(userId: UserId) {
    return Promise.resolve(
      this.rows
        .filter((row) => row.owner === userId)
        .map(({ book, chapters }) => ({ book, chapters })),
    );
  }

  load(userId: UserId, bookId: string) {
    const row = this.own(userId, bookId);
    return Promise.resolve(row ? { book: row.book, chapters: row.chapters } : null);
  }

  update(
    userId: UserId,
    bookId: string,
    changes: BookChanges & { resetChapters: boolean },
  ): Promise<void> {
    const row = this.own(userId, bookId);
    if (!row) return Promise.resolve();
    row.book = {
      ...row.book,
      ...(changes.title === undefined ? {} : { title: changes.title }),
      ...(changes.mode === undefined ? {} : { mode: changes.mode }),
      ...(changes.clipLength === undefined ? {} : { clipLength: changes.clipLength }),
    };
    const included = changes.includedPositions;
    row.chapters = row.chapters.map((chapter) => ({
      ...chapter,
      ...(included === undefined ? {} : { included: included.includes(chapter.position) }),
      ...(changes.resetChapters ? { status: 'pending' as const } : {}),
    }));
    if (changes.resetChapters) row.feeds.clear();
    return Promise.resolve();
  }

  delete(userId: UserId, bookId: string): Promise<boolean> {
    const index = this.rows.findIndex((row) => row.owner === userId && row.book.id === bookId);
    if (index >= 0) this.rows.splice(index, 1);
    return Promise.resolve(index >= 0);
  }

  saveCover(userId: UserId, bookId: string, data: Uint8Array, at: Date): Promise<boolean> {
    const row = this.own(userId, bookId);
    if (row) {
      row.cover = { data, updatedAt: at.toISOString() };
      row.book = { ...row.book, coverPath: `${userId}/${bookId}.jpg` };
    }
    return Promise.resolve(row !== undefined);
  }

  loadCover(userId: UserId, bookId: string): Promise<BookCover | null> {
    return Promise.resolve(this.own(userId, bookId)?.cover ?? null);
  }

  loadChapterFeed(userId: UserId, bookId: string, position: number) {
    return Promise.resolve(this.own(userId, bookId)?.feeds.get(position) ?? null);
  }

  saveChapterFeed(
    userId: UserId,
    bookId: string,
    position: number,
    data: Parameters<BookRepository['saveChapterFeed']>[3],
  ): Promise<boolean> {
    const row = this.own(userId, bookId);
    if (row?.book.mode !== data.mode) return Promise.resolve(false);
    row.chapters = row.chapters.map((chapter) =>
      chapter.position === position ? { ...chapter, status: 'ready' as const } : chapter,
    );
    row.feeds.set(position, {
      bookId,
      position,
      title: 't',
      mode: data.mode,
      promptVersion: data.promptVersion,
      generatedAt: data.at.toISOString(),
      feed: { ...data.feed, mode: data.mode },
    });
    return Promise.resolve(true);
  }

  saveFilePart(userId: UserId, bookId: string, part: number, data: Uint8Array) {
    const row = this.own(userId, bookId);
    if (!row) return Promise.resolve(false);
    if (part === 0) row.fileParts.clear();
    row.fileParts.set(part, data);
    row.book = { ...row.book, fileOnServer: false };
    return Promise.resolve(true);
  }

  completeFile(userId: UserId, bookId: string, expected: { parts: number; bytes: number }) {
    const row = this.own(userId, bookId);
    if (!row) return Promise.resolve('not-found' as const);
    const bytes = [...row.fileParts.values()].reduce((sum, part) => sum + part.byteLength, 0);
    if (row.fileParts.size !== expected.parts || bytes !== expected.bytes) {
      return Promise.resolve('incomplete' as const);
    }
    row.book = { ...row.book, fileOnServer: true };
    return Promise.resolve('ok' as const);
  }

  loadFilePart(userId: UserId, bookId: string, part: number) {
    const row = this.own(userId, bookId);
    return Promise.resolve(row?.book.fileOnServer ? (row.fileParts.get(part) ?? null) : null);
  }

  deleteFile(userId: UserId, bookId: string) {
    const row = this.own(userId, bookId);
    if (row) {
      row.fileParts.clear();
      row.book = { ...row.book, fileOnServer: false };
    }
    return Promise.resolve();
  }

  markChapter(
    userId: UserId,
    bookId: string,
    position: number,
    status: StoredChapter['status'],
  ): Promise<void> {
    const row = this.own(userId, bookId);
    if (row)
      row.chapters = row.chapters.map((chapter) =>
        chapter.position === position ? { ...chapter, status } : chapter,
      );
    return Promise.resolve();
  }
}

/** Libro PDF di due capitoli (pagine 10–20 e 21–40). */
function newBook(overrides: Partial<NewBook> = {}): NewBook {
  return {
    title: 'Algoritmi in pratica',
    format: 'pdf',
    mode: 'study',
    clipLength: 'short',
    language: 'it',
    pageCount: 40,
    fileBytes: 1000,
    fingerprint: 'a'.repeat(64),
    chapters: [
      { position: 0, title: 'Heap', pageStart: 10, pageEnd: 20, included: true },
      { position: 1, title: 'Grafi', pageStart: 21, pageEnd: 40, included: true },
    ],
    ...overrides,
  };
}

let books: MemoryBooks;
beforeEach(() => {
  books = new MemoryBooks();
});

describe('CreateBook', () => {
  it('crea il libro una volta per impronta', async () => {
    const create = new CreateBook(books);
    const first = await create.execute(anna, newBook());
    const again = await create.execute(anna, newBook({ title: 'Altro titolo' }));
    expect(first.created).toBe(true);
    expect(again).toEqual({ bookId: first.bookId, created: false });
    expect(books.rows).toHaveLength(1);
  });

  it('ferma oltre il limite di libri', async () => {
    books.extraBooks = BOOK_LIMITS.books;
    await expect(new CreateBook(books).execute(anna, newBook())).rejects.toMatchObject({
      code: 'LIMIT_REACHED',
    });
  });
});

describe('libreria e scheda del libro', () => {
  it("elenca con l'avanzamento e apre il libro", async () => {
    const { bookId } = await new CreateBook(books).execute(anna, newBook());
    const [summary] = await new ListBooks(books).execute(anna);
    expect(summary?.progress).toEqual({ ready: 0, total: 2, failed: 0, status: 'new' });
    const detail = await new GetBook(books).execute(anna, bookId);
    expect(detail.chapters).toHaveLength(2);
    await expect(new GetBook(books).execute('bruno' as UserId, bookId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('cancella solo i propri libri', async () => {
    const { bookId } = await new CreateBook(books).execute(anna, newBook());
    await expect(new DeleteBook(books).execute('bruno' as UserId, bookId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await new DeleteBook(books).execute(anna, bookId);
    expect(books.rows).toEqual([]);
  });
});

describe('copertina', () => {
  it('salva solo un JPEG non troppo grande e lo rilegge', async () => {
    const { bookId } = await new CreateBook(books).execute(anna, newBook());
    const save = new SaveBookCover(books, clock);
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    await expect(new GetBookCover(books).execute(anna, bookId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(
      save.execute(anna, bookId, new Uint8Array([0x89, 0x50, 0x4e, 0x47])),
    ).rejects.toMatchObject({
      code: 'INVALID_CONTENT',
    });
    const big = new Uint8Array(COVER_MAX_BYTES + 1);
    big.set(jpeg);
    await expect(save.execute(anna, bookId, big)).rejects.toMatchObject({ code: 'LIMIT_REACHED' });
    await expect(save.execute('bruno' as UserId, bookId, jpeg)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await save.execute(anna, bookId, jpeg);
    expect(await new GetBookCover(books).execute(anna, bookId)).toEqual({
      data: jpeg,
      updatedAt: '2026-11-29T12:00:00.000Z',
    });
  });
});

describe('UpdateBook', () => {
  it('cambia capitoli inclusi e titolo senza perdere il feed', async () => {
    const { bookId } = await new CreateBook(books).execute(anna, newBook());
    await new SaveChapterFeed(books, clock).execute(anna, bookId, 0, {
      mode: 'study',
      promptVersion: '2026-11-29.1',
      feed: studyFeed,
    });
    const updated = await new UpdateBook(books, clock).execute(anna, bookId, {
      title: '  Nuovo  titolo ',
      includedPositions: [0],
    });
    expect(updated.title).toBe('Nuovo titolo');
    expect(updated.progress).toEqual({ ready: 1, total: 1, failed: 0, status: 'ready' });
  });

  it('Studia rimette in coda tutti i capitoli', async () => {
    const { bookId } = await new CreateBook(books).execute(anna, newBook({ mode: 'read' }));
    await new SaveChapterFeed(books, clock).execute(anna, bookId, 0, {
      mode: 'read',
      promptVersion: '2026-11-29.1',
      feed: readFeed,
    });
    const updated = await new UpdateBook(books, clock).execute(anna, bookId, { mode: 'study' });
    expect(updated.mode).toBe('study');
    expect(updated.progress.status).toBe('new');
    await expect(new GetChapterFeed(books).execute(anna, bookId, 0)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it.each([
    [{ includedPositions: [] }, 'INVALID_CONTENT'],
    [{ includedPositions: [7] }, 'INVALID_CONTENT'],
    [{ title: '   ' }, 'INVALID_TEXT'],
  ])('rifiuta %j', async (changes, code) => {
    const { bookId } = await new CreateBook(books).execute(anna, newBook());
    await expect(new UpdateBook(books, clock).execute(anna, bookId, changes)).rejects.toMatchObject(
      { code },
    );
  });

  it('rifiuta un libro che non esiste', async () => {
    await expect(
      new UpdateBook(books, clock).execute(anna, 'nessuno', { mode: 'read' }),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('elaborazione da Claude Desktop', () => {
  it('propone il prossimo capitolo dei libri non completi, dal più vecchio', async () => {
    const create = new CreateBook(books);
    const older = await create.execute(anna, newBook());
    const newer = await create.execute(
      anna,
      newBook({ fingerprint: 'b'.repeat(64), title: 'Reti' }),
    );
    const save = new SaveChapterFeed(books, clock);
    expect(
      await save.execute(anna, older.bookId, 0, {
        mode: 'study',
        promptVersion: '2026-11-29.1',
        feed: studyFeed,
      }),
    ).toEqual({
      ready: 1,
      total: 2,
      failed: 0,
      status: 'processing',
    });
    const queue = await new ListBooksToProcess(books).execute(anna);
    expect(queue.map((item) => [item.book.id, item.nextChapter.position])).toEqual([
      [older.bookId, 1],
      [newer.bookId, 0],
    ]);
  });

  it('salta i libri completi', async () => {
    const { bookId } = await new CreateBook(books).execute(
      anna,
      newBook({
        chapters: [{ position: 0, title: 'Heap', pageStart: 10, pageEnd: 20, included: true }],
      }),
    );
    await new SaveChapterFeed(books, clock).execute(anna, bookId, 0, {
      mode: 'study',
      promptVersion: '2026-11-29.1',
      feed: studyFeed,
    });
    expect(await new ListBooksToProcess(books).execute(anna)).toEqual([]);
    const feed = await new GetChapterFeed(books).execute(anna, bookId, 0);
    expect(feed.feed.mode).toBe('study');
  });

  it("rifiuta un feed non valido, di un capitolo inesistente o di un'altra modalità", async () => {
    const { bookId } = await new CreateBook(books).execute(anna, newBook());
    const save = new SaveChapterFeed(books, clock);
    const input = { mode: 'study' as const, promptVersion: '2026-11-29.1', feed: readFeed };
    await expect(save.execute(anna, bookId, 0, input)).rejects.toBeInstanceOf(
      ChapterFeedValidationError,
    );
    await expect(save.execute(anna, bookId, 9, input)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(save.execute(anna, bookId, 0, { ...input, mode: 'read' })).rejects.toMatchObject({
      code: 'SOURCES_CHANGED',
    });
  });

  it('rifiuta se la modalità cambia durante il salvataggio', async () => {
    const { bookId } = await new CreateBook(books).execute(anna, newBook());
    books.saveChapterFeed = () => Promise.resolve(false);
    await expect(
      new SaveChapterFeed(books, clock).execute(anna, bookId, 0, {
        mode: 'study',
        promptVersion: '2026-11-29.1',
        feed: studyFeed,
      }),
    ).rejects.toMatchObject({ code: 'SOURCES_CHANGED' });
  });

  it('segna un capitolo fallito e lo ripropone dopo gli altri', async () => {
    const { bookId } = await new CreateBook(books).execute(anna, newBook());
    const report = new ReportChapterError(books);
    await report.execute(anna, bookId, 0, '  Il PDF non ha testo: serve OCR ');
    await expect(report.execute(anna, bookId, 5, 'x')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const [item] = await new ListBooksToProcess(books).execute(anna);
    expect(item?.nextChapter.position).toBe(1);
    expect(item?.progress.failed).toBe(1);
  });
});

describe('copia del file sul server (ADR 0027)', () => {
  const MB = 1024 * 1024;

  it('carica le parti, chiude la copia e la cancella quando il libro è pronto', async () => {
    const { bookId } = await new CreateBook(books).execute(
      anna,
      newBook({
        fileBytes: 5 * MB,
        chapters: [{ position: 0, title: 'Heap', pageStart: 10, pageEnd: 20, included: true }],
      }),
    );
    const upload = new UploadBookFilePart(books);
    const read = new ReadBookFilePart(books);
    await upload.execute(anna, bookId, 0, new Uint8Array(4 * MB));
    // A metà caricamento il file non si legge.
    await expect(new CompleteBookFile(books, clock).execute(anna, bookId)).rejects.toMatchObject({
      code: 'INVALID_CONTENT',
    });
    await expect(read.execute(anna, bookId, 0)).rejects.toMatchObject({ code: 'NOT_FOUND' });

    await upload.execute(anna, bookId, 1, new Uint8Array(MB).fill(7));
    await new CompleteBookFile(books, clock).execute(anna, bookId);
    expect((await new GetBook(books).execute(anna, bookId)).fileOnServer).toBe(true);
    expect((await read.execute(anna, bookId, 1))[0]).toBe(7);

    await new SaveChapterFeed(books, clock).execute(anna, bookId, 0, {
      mode: 'study',
      promptVersion: '2026-11-29.1',
      feed: studyFeed,
    });
    expect((await new GetBook(books).execute(anna, bookId)).fileOnServer).toBe(false);
    await expect(read.execute(anna, bookId, 0)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('rifiuta parti di dimensione sbagliata e libri di altri', async () => {
    const { bookId } = await new CreateBook(books).execute(anna, newBook({ fileBytes: 10 }));
    const upload = new UploadBookFilePart(books);
    await expect(upload.execute(anna, bookId, 0, new Uint8Array(9))).rejects.toMatchObject({
      code: 'INVALID_CONTENT',
    });
    await expect(
      upload.execute('bruno' as UserId, bookId, 0, new Uint8Array(10)),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
