import type { BookDetail, StoredChapterFeed } from '@epicfeed/library';
import { DomainError } from '@epicfeed/shared';
import { describe, expect, it, vi } from 'vitest';
import type { BooksHandlerDeps } from './books-handler';
import {
  handleCreateBook,
  handleDeleteBook,
  handleGetBook,
  handleGetChapterFeed,
  handleListBooks,
  handleUpdateBook,
} from './books-handler';

vi.mock('server-only', () => ({}));

const user = '0a0a0a0a-0000-4000-8000-00000000000a';
const bookId = '80000000-0000-4000-8000-000000000001';
const origin = 'http://localhost';

const newBook = {
  title: 'Algoritmi in pratica',
  format: 'pdf',
  mode: 'study',
  clipLength: 'short',
  language: 'it',
  pageCount: 40,
  fileBytes: 1000,
  fingerprint: 'a'.repeat(64),
  chapters: [{ position: 0, title: 'Heap', pageStart: 1, pageEnd: 40, included: true }],
} as const;

const detail = { id: bookId, title: 'Algoritmi in pratica', chapters: [] } as unknown as BookDetail;

function deps(overrides: Partial<BooksHandlerDeps> = {}): BooksHandlerDeps {
  return {
    currentUserId: () => Promise.resolve(user),
    listBooks: () => Promise.resolve([]),
    createBook: () => Promise.resolve({ bookId, created: true }),
    getBook: () => Promise.resolve(detail),
    updateBook: () => Promise.resolve(detail),
    deleteBook: () => Promise.resolve(),
    getChapterFeed: () => Promise.resolve({ bookId, position: 0 } as StoredChapterFeed),
    logError: vi.fn(),
    ...overrides,
  };
}

const send = (method: string, payload: unknown, headers: Record<string, string> = { origin }) =>
  new Request(`${origin}/api/books`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof payload === 'string' ? payload : JSON.stringify(payload),
  });

describe('libreria dalla web app', () => {
  it('elenca solo con la sessione e nasconde gli errori inattesi', async () => {
    expect((await handleListBooks(deps())).status).toBe(200);
    expect(
      (await handleListBooks(deps({ currentUserId: () => Promise.resolve(null) }))).status,
    ).toBe(401);
    const logError = vi.fn();
    const broken = await handleListBooks(
      deps({ listBooks: () => Promise.reject(new Error('db')), logError }),
    );
    expect(broken.status).toBe(500);
    expect(logError).toHaveBeenCalled();
  });

  it('crea il libro senza i campi assenti e distingue i doppioni', async () => {
    const createBook = vi.fn(() => Promise.resolve({ bookId, created: true }));
    const created = await handleCreateBook(send('POST', newBook), deps({ createBook }));
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ bookId });
    expect(createBook).toHaveBeenCalledWith(user, {
      ...newBook,
      chapters: [{ position: 0, title: 'Heap', pageStart: 1, pageEnd: 40, included: true }],
    });
    const again = await handleCreateBook(
      send('POST', newBook),
      deps({ createBook: () => Promise.resolve({ bookId, created: false }) }),
    );
    expect(again.status).toBe(200);
  });

  it('rifiuta richieste da altri siti, corpi non validi e regole violate', async () => {
    expect(
      (await handleCreateBook(send('POST', newBook, { origin: 'https://evil.test' }), deps()))
        .status,
    ).toBe(403);
    expect((await handleCreateBook(send('POST', '{'), deps())).status).toBe(400);
    expect(
      (await handleCreateBook(send('POST', { ...newBook, format: 'mobi' }), deps())).status,
    ).toBe(400);
    expect((await handleCreateBook(send('POST', 'x'.repeat(200_000)), deps())).status).toBe(413);
    const limit = await handleCreateBook(
      send('POST', newBook),
      deps({ createBook: () => Promise.reject(new DomainError('LIMIT_REACHED', 'troppi')) }),
    );
    expect(limit.status).toBe(409);
    const invalid = await handleCreateBook(
      send('POST', newBook),
      deps({ createBook: () => Promise.reject(new DomainError('INVALID_CONTENT', 'pagine')) }),
    );
    expect(invalid.status).toBe(422);
  });

  it('apre, modifica e cancella un libro', async () => {
    expect((await handleGetBook(bookId.toUpperCase(), deps())).status).toBe(200);
    expect((await handleGetBook('x', deps())).status).toBe(404);
    const missing = await handleGetBook(
      bookId,
      deps({ getBook: () => Promise.reject(new DomainError('NOT_FOUND', 'no')) }),
    );
    expect(missing.status).toBe(404);

    const updateBook = vi.fn(() => Promise.resolve(detail));
    const updated = await handleUpdateBook(
      send('PATCH', { mode: 'study' }),
      bookId,
      deps({ updateBook }),
    );
    expect(updated.status).toBe(200);
    expect(updateBook).toHaveBeenCalledWith(user, bookId, { mode: 'study' });
    expect((await handleUpdateBook(send('PATCH', {}), bookId, deps())).status).toBe(400);
    expect((await handleUpdateBook(send('PATCH', { mode: 'study' }), 'x', deps())).status).toBe(
      404,
    );

    const removed = await handleDeleteBook(send('DELETE', ''), bookId, deps());
    expect(removed.status).toBe(204);
    expect((await handleDeleteBook(send('DELETE', '', {}), bookId, deps())).status).toBe(403);
  });

  it('legge un capitolo pronto', async () => {
    expect((await handleGetChapterFeed(bookId, '0', deps())).status).toBe(200);
    expect((await handleGetChapterFeed(bookId, '-1', deps())).status).toBe(404);
    const notReady = await handleGetChapterFeed(
      bookId,
      '3',
      deps({ getChapterFeed: () => Promise.reject(new DomainError('NOT_FOUND', 'no')) }),
    );
    expect(notReady.status).toBe(404);
  });
});
