import { describe, expect, it, vi } from 'vitest';
import type { KeyValueStore } from '../feed/storage';
import type { InspectedBook } from './book-inspector';
import { fixtureChapter } from './testing/chapter-fixture';
import type { FetchLike } from './library-client';
import {
  coverUrl,
  createBook,
  deleteBook,
  getBook,
  getChapter,
  listBooks,
  readCachedChapter,
  updateBook,
  uploadCover,
} from './library-client';

const bookId = '80000000-0000-4000-8000-000000000001';
const stored = {
  id: bookId,
  title: 'Heaps',
  author: null,
  format: 'pdf',
  mode: 'study',
  clipLength: 'short',
  language: 'it',
  pageCount: 10,
  fileBytes: 1000,
  fingerprint: 'a'.repeat(64),
  coverPath: null,
  createdAt: '2026-11-29T10:00:00.000Z',
  updatedAt: '2026-11-29T10:00:00.000Z',
  progress: { ready: 0, total: 1, failed: 0, status: 'new' },
};
const detail = {
  ...stored,
  chapters: [
    {
      id: bookId,
      position: 0,
      title: 'Uno',
      pageStart: 1,
      pageEnd: 10,
      included: true,
      status: 'pending',
    },
  ],
};

const json = (body: unknown, status = 200) => Promise.resolve(Response.json(body, { status }));

const inspected: InspectedBook = {
  fileName: 'heaps.pdf',
  format: 'pdf',
  fileBytes: 1000,
  fingerprint: 'a'.repeat(64),
  title: 'Heaps',
  author: null,
  language: 'it',
  pageCount: 10,
  chapters: [
    { position: 0, title: 'Uno', pageStart: 1, pageEnd: 5, included: true },
    { position: 1, title: 'Due', pageStart: 6, pageEnd: 10, included: true },
  ],
  cover: new Blob(['jpeg'], { type: 'image/jpeg' }),
};

describe('client dei libri', () => {
  it('elenca e apre i libri', async () => {
    const list = await listBooks(() => json({ books: [stored] }));
    expect(list).toMatchObject({ status: 'ok', value: [{ id: bookId }] });
    const book = await getBook(bookId, () => json({ book: detail }));
    expect(book).toMatchObject({ status: 'ok', value: { chapters: [{ title: 'Uno' }] } });
  });

  it('crea il libro con i capitoli scelti e poi salva la copertina', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetchFn: FetchLike = (url, init) => {
      calls.push({ url, ...(init ? { init } : {}) });
      return url.endsWith('/cover') ? json({ saved: true }) : json({ bookId }, 201);
    };
    const result = await createBook(
      inspected,
      { mode: 'read', clipLength: 'long', included: new Set([1]) },
      fetchFn,
    );
    expect(result).toEqual({ status: 'ok', value: bookId });
    const body = JSON.parse(calls[0]?.init?.body as string) as Record<string, unknown>;
    expect(body).toMatchObject({ mode: 'read', clipLength: 'long', pageCount: 10 });
    expect(body).not.toHaveProperty('author');
    expect((body.chapters as { included: boolean }[]).map((c) => c.included)).toEqual([
      false,
      true,
    ]);
    expect(calls[1]?.url).toBe(`/api/books/${bookId}/cover`);
    expect(calls[1]?.init?.headers).toEqual({ 'content-type': 'image/jpeg' });
  });

  it('riporta il messaggio del server, la rete assente e le risposte inattese', async () => {
    expect(
      await createBook(
        { ...inspected, cover: null },
        { mode: 'study', clipLength: 'short', included: new Set([0]) },
        () => json({ error: { code: 'CONFLICT', message: 'Hai già 300 libri.' } }, 409),
      ),
    ).toEqual({ status: 'failed', message: 'Hai già 300 libri.' });
    expect(await listBooks(() => Promise.reject(new Error('offline')))).toMatchObject({
      status: 'failed',
      message: expect.stringContaining('connessione') as string,
    });
    expect(await listBooks(() => json({ nope: true }))).toMatchObject({ status: 'failed' });
    expect(await getBook(bookId, () => json({}, 500))).toEqual({
      status: 'failed',
      message: 'Non riesco ad aprire il libro: riprova.',
    });
  });

  it('modifica, cambia copertina e cancella', async () => {
    const fetchFn = vi.fn<FetchLike>(() => json({ book: detail }));
    expect((await updateBook(bookId, { mode: 'read' }, fetchFn)).status).toBe('ok');
    expect(fetchFn).toHaveBeenCalledWith(
      `/api/books/${bookId}`,
      expect.objectContaining({ method: 'PATCH', body: '{"mode":"read"}' }),
    );
    expect(await uploadCover(bookId, new Blob(['x']), () => json({ saved: true }))).toEqual({
      status: 'ok',
      value: true,
    });
    expect(
      await deleteBook(bookId, () => Promise.resolve(new Response(null, { status: 204 }))),
    ).toEqual({ status: 'ok', value: true });
  });

  it('costruisce l’indirizzo della copertina solo se c’è', () => {
    expect(coverUrl({ id: bookId, coverPath: null, updatedAt: 'x' })).toBeNull();
    expect(coverUrl({ id: bookId, coverPath: 'a/b.jpg', updatedAt: '2026-11-29T10:00:00Z' })).toBe(
      `/api/books/${bookId}/cover?v=2026-11-29T10%3A00%3A00Z`,
    );
  });

  it('apre un capitolo e lo salva; senza rete usa la copia del capitolo e del libro', async () => {
    const memory = new Map<string, string>();
    const store: KeyValueStore = {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => {
        memory.set(key, value);
      },
      removeItem: (key) => {
        memory.delete(key);
      },
    };
    const chapter = { ...fixtureChapter(0), bookId };
    const offline = () => Promise.reject(new Error('offline'));

    expect(await getChapter(bookId, 0, offline, store)).toMatchObject({ status: 'failed' });
    expect(readCachedChapter(bookId, 0, store)).toBeNull();

    const fresh = await getChapter(bookId, 0, () => json({ chapter }), store);
    expect(fresh).toMatchObject({ status: 'ok', value: { offline: false } });
    expect(readCachedChapter(bookId, 0, store)?.title).toBe('Heap binari');
    expect(await getChapter(bookId, 0, offline, store)).toMatchObject({
      status: 'ok',
      value: { offline: true, chapter: { position: 0 } },
    });
    // Un errore del server non è assenza di rete: niente copia.
    expect(await getChapter(bookId, 0, () => json({}, 404), store)).toMatchObject({
      status: 'failed',
    });

    await getBook(bookId, () => json({ book: detail }), store);
    expect(await getBook(bookId, offline, store)).toMatchObject({
      status: 'ok',
      value: { id: bookId },
    });
  });
});
