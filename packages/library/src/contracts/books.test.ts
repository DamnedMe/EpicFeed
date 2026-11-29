import { describe, expect, it } from 'vitest';
import { readFeed } from '../testing.js';
import {
  bookCreatedResponseSchema,
  bookResponseSchema,
  booksToProcessResponseSchema,
  chapterFeedResponseSchema,
  createBookRequestSchema,
  saveChapterFeedRequestSchema,
  updateBookRequestSchema,
} from './books.js';

const id = '30000000-0000-4000-8000-000000000003';
const book = {
  id,
  title: 'Heaps',
  author: null,
  format: 'epub',
  mode: 'read',
  clipLength: 'short',
  language: 'it',
  pageCount: null,
  fileBytes: 1000,
  fingerprint: 'a'.repeat(64),
  coverPath: null,
  createdAt: '2026-11-29T10:00:00.000Z',
  updatedAt: '2026-11-29T10:00:00.000Z',
};
const chapter = {
  id,
  position: 0,
  title: 'Uno',
  href: 'a.xhtml',
  included: true,
  status: 'pending',
};
const progress = { ready: 0, total: 1, failed: 0, status: 'new' };

describe('contratti dei libri', () => {
  it('accetta le richieste valide e rifiuta campi estranei', () => {
    const request = {
      title: 'Heaps',
      format: 'pdf',
      mode: 'study',
      clipLength: 'short',
      language: 'en',
      pageCount: 10,
      fileBytes: 1000,
      fingerprint: 'b'.repeat(64),
      chapters: [{ position: 0, title: 'Uno', pageStart: 1, pageEnd: 10, included: true }],
    };
    expect(createBookRequestSchema.safeParse(request).success).toBe(true);
    expect(createBookRequestSchema.safeParse({ ...request, path: 'C:\\libro.pdf' }).success).toBe(
      false,
    );
    expect(createBookRequestSchema.safeParse({ ...request, language: 'ita' }).success).toBe(false);
    expect(updateBookRequestSchema.safeParse({}).success).toBe(false);
    expect(updateBookRequestSchema.safeParse({ mode: 'read' }).success).toBe(true);
    expect(
      saveChapterFeedRequestSchema.safeParse({
        promptVersion: '2026-11-29.1',
        mode: 'read',
        feed: readFeed,
      }).success,
    ).toBe(true);
  });

  it('legge le risposte dell’API', () => {
    const detail = { ...book, progress, chapters: [chapter] };
    expect(bookResponseSchema.parse({ book: detail }).book.chapters[0]?.href).toBe('a.xhtml');
    expect(
      booksToProcessResponseSchema.parse({ books: [{ book, progress, nextChapter: chapter }] })
        .books,
    ).toHaveLength(1);
    expect(bookCreatedResponseSchema.parse({ bookId: id, created: true }).created).toBe(true);
    expect(
      chapterFeedResponseSchema.parse({
        chapter: {
          bookId: id,
          position: 0,
          title: 'Uno',
          mode: 'read',
          promptVersion: '2026-11-29.1',
          generatedAt: '2026-11-29T10:00:00.000Z',
          feed: { ...readFeed, mode: 'read' },
        },
      }).chapter.feed.passages.length,
    ).toBe(readFeed.passages.length);
  });
});
