import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { UserId } from '@epicfeed/shared';
import type { Database } from '@epicfeed/db';
import { setupTestDatabase as setup, TEST_USERS } from '@epicfeed/db/testing';
import {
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
} from '../application/books.js';
import type { NewBook } from '../application/books.js';
import { readFeed, studyFeed } from '../testing.js';
import { DrizzleBookRepository } from './book-repository.js';

const anna = TEST_USERS.anna as UserId;
const bruno = TEST_USERS.bruno as UserId;
const clock = { now: () => new Date('2026-11-29T12:00:00Z') };
const promptVersion = '2026-11-29.1';

let pg: PGlite;
let db: Database;
let repo: DrizzleBookRepository;

beforeAll(async () => {
  ({ pg, db } = await setup());
  repo = new DrizzleBookRepository(db);
});

afterAll(async () => {
  await pg.close();
});

/** Libro PDF di due capitoli (pagine 10–20 e 21–40). */
function newBook(fingerprint: string, mode: 'study' | 'read' = 'study'): NewBook {
  return {
    title: 'Algoritmi in pratica',
    author: 'Anna Rossi',
    format: 'pdf',
    mode,
    clipLength: 'short',
    language: 'it',
    pageCount: 40,
    fileBytes: 1000,
    fingerprint,
    chapters: [
      { position: 0, title: 'Heap', pageStart: 10, pageEnd: 20, included: true },
      { position: 1, title: 'Grafi', pageStart: 21, pageEnd: 40, included: true },
    ],
  };
}

describe('DrizzleBookRepository', () => {
  it('crea, elenca e apre i libri di ognuno', async () => {
    const { bookId } = await new CreateBook(repo).execute(anna, newBook('1'.repeat(64)));
    expect(await new CreateBook(repo).execute(anna, newBook('1'.repeat(64)))).toEqual({
      bookId,
      created: false,
    });
    // Lo stesso file per un altro studente è un altro libro.
    expect((await new CreateBook(repo).execute(bruno, newBook('1'.repeat(64)))).created).toBe(true);

    const library = await new ListBooks(repo).execute(anna);
    expect(library.map((book) => [book.title, book.author, book.progress.total])).toEqual([
      ['Algoritmi in pratica', 'Anna Rossi', 2],
    ]);
    const detail = await new GetBook(repo).execute(anna, bookId);
    expect(
      detail.chapters.map((chapter) => [chapter.position, chapter.pageStart, chapter.href]),
    ).toEqual([
      [0, 10, undefined],
      [1, 21, undefined],
    ]);
    await expect(new GetBook(repo).execute(bruno, bookId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(await repo.count(anna)).toBe(1);
  });

  it('salva il feed, lo rilegge e lo rimette in coda con Studia', async () => {
    const { bookId } = await new CreateBook(repo).execute(anna, newBook('2'.repeat(64), 'read'));
    const save = new SaveChapterFeed(repo, clock);
    expect(
      await save.execute(anna, bookId, 0, { mode: 'read', promptVersion, feed: readFeed }),
    ).toMatchObject({
      ready: 1,
      status: 'processing',
    });
    const feed = await new GetChapterFeed(repo).execute(anna, bookId, 0);
    expect(feed).toMatchObject({
      title: 'Heap',
      mode: 'read',
      promptVersion,
      generatedAt: '2026-11-29T12:00:00.000Z',
    });
    expect(feed.feed.passages).toHaveLength(3);
    await expect(new GetChapterFeed(repo).execute(bruno, bookId, 0)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });

    const updated = await new UpdateBook(repo, clock).execute(anna, bookId, {
      mode: 'study',
      includedPositions: [0],
    });
    expect(updated.mode).toBe('study');
    expect(updated.chapters.map((chapter) => [chapter.included, chapter.status])).toEqual([
      [true, 'pending'],
      [false, 'pending'],
    ]);
    await expect(new GetChapterFeed(repo).execute(anna, bookId, 0)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    // Un feed generato per la vecchia modalità non entra più.
    expect(
      await repo.saveChapterFeed(anna, bookId, 0, {
        mode: 'read',
        promptVersion,
        feed: readFeed,
        at: clock.now(),
      }),
    ).toBe(false);
    expect(
      await save.execute(anna, bookId, 0, { mode: 'study', promptVersion, feed: studyFeed }),
    ).toMatchObject({
      status: 'ready',
    });
  });

  it('segna gli errori senza toccare i capitoli pronti e propone i capitoli da elaborare', async () => {
    const { bookId } = await new CreateBook(repo).execute(anna, newBook('3'.repeat(64)));
    await new SaveChapterFeed(repo, clock).execute(anna, bookId, 0, {
      mode: 'study',
      promptVersion,
      feed: studyFeed,
    });
    const report = new ReportChapterError(repo);
    await report.execute(anna, bookId, 0, 'tardivo');
    await report.execute(anna, bookId, 1, 'Il PDF non ha testo');
    const detail = await new GetBook(repo).execute(anna, bookId);
    expect(detail.chapters.map((chapter) => chapter.status)).toEqual(['ready', 'error']);
    const queue = await new ListBooksToProcess(repo).execute(anna);
    expect(queue.find((item) => item.book.id === bookId)?.nextChapter.position).toBe(1);
  });

  it('cancella solo i propri libri, con i capitoli', async () => {
    const { bookId } = await new CreateBook(repo).execute(anna, newBook('4'.repeat(64)));
    await expect(new DeleteBook(repo).execute(bruno, bookId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await new DeleteBook(repo).execute(anna, bookId);
    const left = await pg.query(`select 1 from book_chapters where book_id = $1`, [bookId]);
    expect(left.rows).toEqual([]);
  });

  it('salva, sostituisce e rilegge la copertina solo del proprietario', async () => {
    const { bookId } = await new CreateBook(repo).execute(anna, newBook('5'.repeat(64)));
    const save = new SaveBookCover(repo, clock);
    const jpeg = (last: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, last]);
    await save.execute(anna, bookId, jpeg(1));
    await save.execute(anna, bookId, jpeg(2));
    const cover = await new GetBookCover(repo).execute(anna, bookId);
    expect([...cover.data]).toEqual([0xff, 0xd8, 0xff, 0xe0, 2]);
    expect(cover.updatedAt).toBe('2026-11-29T12:00:00.000Z');
    expect((await new GetBook(repo).execute(anna, bookId)).coverPath).toBe(`${anna}/${bookId}.jpg`);
    await expect(save.execute(bruno, bookId, jpeg(3))).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(new GetBookCover(repo).execute(bruno, bookId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('tiene la copia del file finché il libro non è pronto, solo per il proprietario', async () => {
    const base = newBook('7'.repeat(64));
    const book = { ...base, fileBytes: 6, chapters: base.chapters.slice(0, 1) };
    const { bookId } = await new CreateBook(repo).execute(anna, book);
    await new UploadBookFilePart(repo).execute(anna, bookId, 0, new Uint8Array([1, 2, 3, 4, 5, 6]));
    const read = new ReadBookFilePart(repo);
    // Prima della chiusura il file non si legge.
    await expect(read.execute(anna, bookId, 0)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await new CompleteBookFile(repo, clock).execute(anna, bookId);
    expect((await new GetBook(repo).execute(anna, bookId)).fileOnServer).toBe(true);
    expect([...(await read.execute(anna, bookId, 0))]).toEqual([1, 2, 3, 4, 5, 6]);
    await expect(read.execute(bruno, bookId, 0)).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const save = new SaveChapterFeed(repo, clock);
    await save.execute(anna, bookId, 0, { mode: 'study', promptVersion, feed: studyFeed });
    expect((await new GetBook(repo).execute(anna, bookId)).fileOnServer).toBe(false);
    const [left] = await pg
      .query<{ n: number }>('select count(*)::int as n from book_file_parts where book_id = $1', [
        bookId,
      ])
      .then((result) => result.rows);
    expect(left?.n).toBe(0);
  });
});
