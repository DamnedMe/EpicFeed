import type { BookDetail } from '@epicfeed/library';
import { ChapterFeedValidationError } from '@epicfeed/library';
import { DomainError } from '@epicfeed/shared';
import { describe, expect, it, vi } from 'vitest';
import { accessDeps, bi, errorOf, record, request, user } from '@/server/generation-test-kit';
import type { BookGenerationDeps } from './book-generation-handler';
import {
  handleCreateBookFromDesktop,
  handleGetBookForDesktop,
  handleGetFilePartForDesktop,
  handleListBooksToProcess,
  handlePutCoverFromDesktop,
  handleReportChapterError,
  handleSaveChapterFeed,
} from './book-generation-handler';

vi.mock('server-only', () => ({}));

const bookId = '80000000-0000-4000-8000-000000000001';
const progress = { ready: 1, total: 2, failed: 0, status: 'processing' } as const;

function deps(overrides: Partial<BookGenerationDeps> = {}): BookGenerationDeps {
  return {
    ...accessDeps(),
    createBook: () => Promise.resolve({ bookId, created: true }),
    listBooksToProcess: () => Promise.resolve([]),
    getBook: () => Promise.resolve({ id: bookId } as BookDetail),
    saveChapterFeed: () => Promise.resolve(progress),
    reportChapterError: () => Promise.resolve(),
    saveCover: () => Promise.resolve(),
    readFilePart: () => Promise.resolve(new Uint8Array([1, 2, 3])),
    ...overrides,
  };
}

const passage = (id: string) => ({
  id,
  quote: 'Un heap è un albero.',
  translation: bi('Un heap è un albero.', 'A heap is a tree.'),
  idea: bi('Idea', 'Idea'),
  context: 'Un heap è un albero.',
});

const feed = {
  promptVersion: '2026-11-29.1',
  mode: 'read',
  feed: {
    idea: bi('Idea', 'Idea'),
    passages: [passage('a'), passage('b'), passage('c')],
    cards: [],
    quiz: [],
    concepts: [],
  },
};

const put = (payload: unknown, position = '0', d = deps()) =>
  handleSaveChapterFeed(
    request(`/api/generation/books/${bookId}/chapters/${position}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
    bookId,
    position,
    d,
  );

describe('libri da Claude Desktop', () => {
  it('elenca i libri da elaborare con il token e conta la lettura', async () => {
    const response = await handleListBooksToProcess(request('/api/generation/books'), deps());
    expect(response.status).toBe(200);
    expect(record).toHaveBeenCalledWith(user, 'read', null);
    expect(
      (await handleListBooksToProcess(request('/api/generation/books', {}, 'sfg_wrong'), deps()))
        .status,
    ).toBe(401);
  });

  it('crea il libro letto sul PC', async () => {
    const body = {
      title: 'Breve storia della rete',
      format: 'epub',
      mode: 'read',
      clipLength: 'medium',
      language: 'it',
      fileBytes: 10,
      fingerprint: 'b'.repeat(64),
      chapters: [{ position: 0, title: 'Arpanet', href: 'c1.xhtml', included: true }],
    };
    const response = await handleCreateBookFromDesktop(
      request('/api/generation/books', { method: 'POST', body: JSON.stringify(body) }),
      deps(),
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ bookId, created: true });
    const invalid = await handleCreateBookFromDesktop(
      request('/api/generation/books', {
        method: 'POST',
        body: JSON.stringify({ ...body, title: '' }),
      }),
      deps(),
    );
    expect(invalid.status).toBe(422);
    expect((await errorOf(invalid)).issues?.[0]?.path).toBe('title');
  });

  it('apre la scheda del libro', async () => {
    expect((await handleGetBookForDesktop(request('/x'), bookId, deps())).status).toBe(200);
    expect((await handleGetBookForDesktop(request('/x'), 'x', deps())).status).toBe(404);
  });

  it("salva il feed e restituisce l'avanzamento", async () => {
    const saveChapterFeed = vi.fn(() => Promise.resolve(progress));
    const response = await put(feed, '1', deps({ saveChapterFeed }));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ progress });
    expect(saveChapterFeed).toHaveBeenCalledWith(user, bookId, 1, feed);
  });

  it('rifiuta forma, regole e modalità cambiata con i problemi', async () => {
    const shape = await put({ ...feed, mode: 'listen' });
    expect(shape.status).toBe(422);
    const rules = await put(
      feed,
      '0',
      deps({
        saveChapterFeed: () =>
          Promise.reject(new ChapterFeedValidationError([{ path: 'passages', message: 'pochi' }])),
      }),
    );
    expect(rules.status).toBe(422);
    expect((await errorOf(rules)).issues).toEqual([{ path: 'passages', message: 'pochi' }]);
    const changed = await put(
      feed,
      '0',
      deps({
        saveChapterFeed: () => Promise.reject(new DomainError('SOURCES_CHANGED', 'modalità')),
      }),
    );
    expect(changed.status).toBe(409);
    expect((await put(feed, '999')).status).toBe(404);
  });

  it('segnala un capitolo che non si riesce a elaborare', async () => {
    const reportChapterError = vi.fn(() => Promise.resolve());
    const url = `/api/generation/books/${bookId}/chapters/2/error`;
    const ok = await handleReportChapterError(
      request(url, { method: 'POST', body: JSON.stringify({ error: 'Il PDF non ha testo' }) }),
      bookId,
      '2',
      deps({ reportChapterError }),
    );
    expect(ok.status).toBe(201);
    expect(reportChapterError).toHaveBeenCalledWith(user, bookId, 2, 'Il PDF non ha testo');
    const invalid = await handleReportChapterError(
      request(url, { method: 'POST', body: JSON.stringify({ error: '' }) }),
      bookId,
      '2',
      deps(),
    );
    expect(invalid.status).toBe(422);
    const missing = await handleReportChapterError(
      request(url, { method: 'POST', body: JSON.stringify({ error: 'x' }) }),
      bookId,
      '2',
      deps({ reportChapterError: () => Promise.reject(new DomainError('NOT_FOUND', 'no')) }),
    );
    expect(missing.status).toBe(404);
  });
});

describe('copertina da Claude Desktop', () => {
  it('salva il JPEG con il token e rifiuta il resto', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const saveCover = vi.fn(() => Promise.resolve());
    const upload = (
      body: Uint8Array<ArrayBuffer>,
      type = 'image/jpeg',
      id = bookId,
      d = deps({ saveCover }),
    ) =>
      handlePutCoverFromDesktop(
        request(`/api/generation/books/${id}/cover`, {
          method: 'PUT',
          headers: { 'content-type': type },
          body,
        }),
        id,
        d,
      );
    expect((await upload(jpeg)).status).toBe(200);
    expect(saveCover).toHaveBeenCalledWith(user, bookId, jpeg);
    expect((await upload(jpeg, 'image/png')).status).toBe(400);
    expect((await upload(jpeg, 'image/jpeg', 'x')).status).toBe(404);
    const missing = await upload(
      jpeg,
      'image/jpeg',
      bookId,
      deps({ saveCover: () => Promise.reject(new DomainError('NOT_FOUND', 'x')) }),
    );
    expect(missing.status).toBe(404);
    const unauthorized = await handlePutCoverFromDesktop(
      request(
        `/api/generation/books/${bookId}/cover`,
        { method: 'PUT', body: jpeg },
        'sfg_sbagliato',
      ),
      bookId,
      deps(),
    );
    expect(unauthorized.status).toBe(401);
  });

  it('scarica una parte del file con il token, 404 se non è sul server', async () => {
    const get = (part: string, d = deps(), auth?: string) =>
      handleGetFilePartForDesktop(
        request(`/api/generation/books/${bookId}/file/${part}`, {}, auth),
        bookId,
        part,
        d,
      );
    const ok = await get('0');
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('application/octet-stream');
    expect([...new Uint8Array(await ok.arrayBuffer())]).toEqual([1, 2, 3]);
    expect((await get('13')).status).toBe(404);
    const missing = await get(
      '0',
      deps({ readFilePart: () => Promise.reject(new DomainError('NOT_FOUND', 'x')) }),
    );
    expect(missing.status).toBe(404);
    expect((await get('0', deps(), 'sfg_sbagliato')).status).toBe(401);
  });
});
