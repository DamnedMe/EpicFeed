import type { BookDetail, StoredChapterFeed } from '@epicfeed/library';
import { DomainError } from '@epicfeed/shared';
import { describe, expect, it, vi } from 'vitest';
import type { BooksHandlerDeps } from './books-handler';
import {
  handleCompleteFile,
  handleCreateBook,
  handleDeleteBook,
  handleGetBook,
  handleGetChapterFeed,
  handleGetCover,
  handleListBooks,
  handlePutCover,
  handlePutFilePart,
  handleUpdateBook,
} from './books-handler';

vi.mock('server-only', () => ({}));

const user = '0a0a0a0a-0000-4000-8000-00000000000a';
const bookId = '80000000-0000-4000-8000-000000000001';
const origin = 'http://localhost';
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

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
    saveCover: () => Promise.resolve(),
    getCover: () => Promise.resolve({ data: jpeg, updatedAt: '2026-11-29T12:00:00.000Z' }),
    saveFilePart: () => Promise.resolve(),
    completeFile: () => Promise.resolve(),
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

describe('copertina', () => {
  const upload = (body: BodyInit, headers: Record<string, string> = {}) =>
    new Request(`${origin}/api/books/${bookId}/cover`, {
      method: 'PUT',
      headers: { origin, 'content-type': 'image/jpeg', ...headers },
      body,
    });

  it('salva un JPEG dalla stessa origine', async () => {
    const saveCover = vi.fn(() => Promise.resolve());
    const saved = await handlePutCover(upload(jpeg), bookId, deps({ saveCover }));
    expect(saved.status).toBe(200);
    expect(saveCover).toHaveBeenCalledWith(user, bookId, jpeg);
  });

  it('rifiuta altre origini, altri tipi, corpi vuoti o troppo grandi', async () => {
    const d = deps();
    expect(
      (await handlePutCover(upload(jpeg, { origin: 'https://x.test' }), bookId, d)).status,
    ).toBe(403);
    expect(
      (await handlePutCover(upload(jpeg, { 'content-type': 'image/png' }), bookId, d)).status,
    ).toBe(400);
    expect((await handlePutCover(upload(new Uint8Array(0)), bookId, d)).status).toBe(400);
    expect((await handlePutCover(upload(new Uint8Array(300 * 1024 + 1)), bookId, d)).status).toBe(
      413,
    );
    expect((await handlePutCover(upload(jpeg), 'non-un-id', d)).status).toBe(404);
    const invalid = await handlePutCover(
      upload(jpeg),
      bookId,
      deps({
        saveCover: () =>
          Promise.reject(
            new DomainError('INVALID_CONTENT', 'La copertina deve essere un’immagine JPEG'),
          ),
      }),
    );
    expect(invalid.status).toBe(422);
  });

  it('serve la copertina con ETag e 304', async () => {
    const get = (headers: Record<string, string> = {}) =>
      handleGetCover(
        new Request(`${origin}/api/books/${bookId}/cover`, { headers }),
        bookId,
        deps(),
      );
    const first = await get();
    expect(first.status).toBe(200);
    expect(first.headers.get('content-type')).toBe('image/jpeg');
    expect(first.headers.get('cache-control')).toContain('private');
    expect(new Uint8Array(await first.arrayBuffer())).toEqual(jpeg);
    const etag = first.headers.get('etag') ?? '';
    expect((await get({ 'if-none-match': etag })).status).toBe(304);
    const missing = await handleGetCover(
      new Request(`${origin}/api/books/${bookId}/cover`),
      bookId,
      deps({ getCover: () => Promise.reject(new DomainError('NOT_FOUND', 'x')) }),
    );
    expect(missing.status).toBe(404);
    expect((await handleGetCover(new Request(origin), 'x', deps())).status).toBe(404);
    expect(
      (
        await handleGetCover(
          new Request(origin),
          bookId,
          deps({ currentUserId: () => Promise.resolve(null) }),
        )
      ).status,
    ).toBe(401);
  });
});

describe('file del libro per Claude Desktop (ADR 0027)', () => {
  const part = (body: BodyInit, headers: Record<string, string> = {}, index = '0') =>
    handlePutFilePart(
      new Request(`${origin}/api/books/${bookId}/file/${index}`, {
        method: 'PUT',
        headers: { origin, 'content-type': 'application/octet-stream', ...headers },
        body,
      }),
      bookId,
      index,
      deps({ saveFilePart }),
    );
  const saveFilePart = vi.fn(() => Promise.resolve());

  it('salva una parte dalla stessa origine', async () => {
    const data = new Uint8Array([1, 2, 3]);
    expect((await part(data, {}, '1')).status).toBe(200);
    expect(saveFilePart).toHaveBeenCalledWith(user, bookId, 1, data);
  });

  it('rifiuta altre origini, altri tipi, indici e parti troppo grandi', async () => {
    const data = new Uint8Array([1]);
    expect((await part(data, { origin: 'https://x.test' })).status).toBe(403);
    expect((await part(data, { 'content-type': 'text/plain' })).status).toBe(400);
    expect((await part(data, {}, '13')).status).toBe(400);
    expect((await part(new Uint8Array(4 * 1024 * 1024 + 1))).status).toBe(413);
  });

  it('chiude il caricamento o dice che mancano parti', async () => {
    const close = (completeFile: BooksHandlerDeps['completeFile']) =>
      handleCompleteFile(
        new Request(`${origin}/api/books/${bookId}/file`, { method: 'POST', headers: { origin } }),
        bookId,
        deps({ completeFile }),
      );
    expect((await close(() => Promise.resolve())).status).toBe(200);
    const missing = await close(() =>
      Promise.reject(new DomainError('INVALID_CONTENT', 'Il file non è arrivato tutto: riprova')),
    );
    expect(missing.status).toBe(422);
  });
});
