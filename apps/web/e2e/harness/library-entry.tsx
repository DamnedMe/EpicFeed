/**
 * Banco di prova della sezione *Libri* (M7) per Playwright: la libreria e la
 * scheda di un libro con l'API dei libri simulata in sessionStorage, così i
 * libri creati dal foglio *Nuovo libro* restano dopo un ricaricamento.
 */
import { mount } from './mount';
import { fixtureBook, fixtureChapter } from '@/features/library/testing/chapter-fixture';
import { BookPage, LibraryPage, ReaderPage } from './pages';

interface FakeBook {
  id: string;
  title: string;
  author: string | null;
  format: 'pdf' | 'epub';
  mode: 'study' | 'read';
  clipLength: string;
  language: string;
  pageCount: number | null;
  fileBytes: number;
  fingerprint: string;
  coverPath: string | null;
  /** Copia del file sul server (ADR 0027), dopo `POST /api/books/:id/file`. */
  fileOnServer?: boolean;
  createdAt: string;
  updatedAt: string;
  chapters: {
    id: string;
    position: number;
    title: string;
    pageStart?: number;
    pageEnd?: number;
    href?: string;
    included: boolean;
    status: 'pending' | 'ready' | 'error';
  }[];
}

/*
 * L'origine del banco (http) non è sicura, quindi il browser non offre
 * crypto.subtle: qui un SHA-256 in JavaScript prende il suo posto, solo per
 * l'impronta del foglio *Nuovo libro*. In produzione (HTTPS) c'è quello vero.
 */
function sha256(data: Uint8Array): ArrayBuffer {
  const k = new Uint32Array(64);
  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  for (let i = 0, n = 2; i < 64; n += 1) {
    let prime = true;
    for (let d = 2; d * d <= n; d += 1) if (n % d === 0) prime = false;
    if (prime) k[(i += 1) - 1] = (Math.cbrt(n) % 1) * 2 ** 32;
  }
  const length = data.length;
  const padded = new Uint8Array(Math.ceil((length + 9) / 64) * 64);
  padded.set(data);
  padded[length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 4, length * 8);
  view.setUint32(padded.length - 8, Math.floor(length / 2 ** 29));
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const a = w[i - 15] ?? 0;
      const b = w[i - 2] ?? 0;
      const s0 = rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3);
      const s1 = rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10);
      w[i] = (w[i - 16] ?? 0) + s0 + (w[i - 7] ?? 0) + s1;
    }
    let [a, b, c, d, e, f, g, hh] = h as unknown as number[];
    for (let i = 0; i < 64; i += 1) {
      const t1 =
        ((hh ?? 0) +
          (rotr(e ?? 0, 6) ^ rotr(e ?? 0, 11) ^ rotr(e ?? 0, 25)) +
          (((e ?? 0) & (f ?? 0)) ^ (~(e ?? 0) & (g ?? 0))) +
          (k[i] ?? 0) +
          (w[i] ?? 0)) >>>
        0;
      const t2 =
        ((rotr(a ?? 0, 2) ^ rotr(a ?? 0, 13) ^ rotr(a ?? 0, 22)) +
          (((a ?? 0) & (b ?? 0)) ^ ((a ?? 0) & (c ?? 0)) ^ ((b ?? 0) & (c ?? 0)))) >>>
        0;
      [hh, g, f, e, d, c, b, a] = [g, f, e, ((d ?? 0) + t1) >>> 0, c, b, a, (t1 + t2) >>> 0];
    }
    [a, b, c, d, e, f, g, hh].forEach((value, i) => {
      h[i] = ((h[i] ?? 0) + (value ?? 0)) >>> 0;
    });
  }
  const out = new DataView(new ArrayBuffer(32));
  h.forEach((value, i) => {
    out.setUint32(i * 4, value);
  });
  return out.buffer;
}
if (!(crypto as Partial<Crypto>).subtle) {
  Object.defineProperty(crypto, 'subtle', {
    value: {
      digest: (_: string, data: ArrayBuffer) => Promise.resolve(sha256(new Uint8Array(data))),
    },
  });
}

const read = (): FakeBook[] =>
  JSON.parse(sessionStorage.getItem('fake-books') ?? '[]') as FakeBook[];
const write = (books: FakeBook[]) => {
  sessionStorage.setItem('fake-books', JSON.stringify(books));
};
const progress = (book: FakeBook) => {
  const included = book.chapters.filter((chapter) => chapter.included);
  const ready = included.filter((chapter) => chapter.status === 'ready').length;
  return {
    ready,
    total: included.length,
    failed: included.filter((chapter) => chapter.status === 'error').length,
    status: ready === 0 ? 'new' : ready === included.length ? 'ready' : 'processing',
  };
};
const summary = ({ chapters: _chapters, ...book }: FakeBook) => ({
  ...book,
  progress: progress({ ...book, chapters: _chapters }),
});
const detail = (book: FakeBook) => ({ ...summary(book), chapters: book.chapters });
const id = (n: number, prefix = '8') =>
  `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// `?seed=1`: un libro da studiare con due capitoli pronti, per il lettore.
if (new URLSearchParams(window.location.search).has('seed') && read().length === 0) {
  write([JSON.parse(JSON.stringify(fixtureBook)) as FakeBook]);
}

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? 'GET';
  const books = read();
  if (url === '/api/books' && method === 'GET') {
    return Response.json({ books: [...books].reverse().map(summary) });
  }
  if (url === '/api/books' && method === 'POST') {
    const body = JSON.parse(init?.body as string) as Omit<FakeBook, 'id' | 'chapters'> & {
      chapters: Omit<FakeBook['chapters'][number], 'id' | 'status'>[];
    };
    const existing = books.find((book) => book.fingerprint === body.fingerprint);
    if (existing) return Response.json({ bookId: existing.id });
    const now = new Date().toISOString();
    const book: FakeBook = {
      ...body,
      author: body.author ?? null,
      pageCount: body.pageCount ?? null,
      id: id(books.length + 1),
      coverPath: null,
      createdAt: now,
      updatedAt: now,
      chapters: body.chapters.map((chapter) => ({
        ...chapter,
        id: id(chapter.position + 1, '9'),
        status: 'pending',
      })),
    };
    write([...books, book]);
    return Response.json({ bookId: book.id }, { status: 201 });
  }
  const chapterMatch = /^\/api\/books\/([\w-]+)\/chapters\/(\d+)$/.exec(url);
  if (chapterMatch) {
    const owner = books.find((item) => item.id === chapterMatch[1]);
    const position = Number(chapterMatch[2]);
    const chapter = owner?.chapters.find((item) => item.position === position);
    if (!owner || chapter?.status !== 'ready') {
      return Response.json(
        { error: { code: 'NOT_FOUND', message: 'Capitolo non pronto.' } },
        { status: 404 },
      );
    }
    return Response.json({
      chapter: { ...fixtureChapter(position, owner.mode), bookId: owner.id },
    });
  }
  // File del libro per Claude Desktop (ADR 0027): parti accettate, poi la chiusura.
  const fileMatch = /^\/api\/books\/([\w-]+)\/file(\/\d+)?$/.exec(url);
  if (fileMatch) {
    const owner = books.find((item) => item.id === fileMatch[1]);
    if (!owner) {
      return Response.json(
        { error: { code: 'NOT_FOUND', message: 'Libro non trovato.' } },
        { status: 404 },
      );
    }
    if (fileMatch[2]) return Response.json({ saved: true });
    write(books.map((item) => (item.id === owner.id ? { ...item, fileOnServer: true } : item)));
    return Response.json({ fileOnServer: true });
  }
  const match = /^\/api\/books\/([\w-]+)(\/cover)?/.exec(url);
  const book = match ? books.find((item) => item.id === match[1]) : undefined;
  if (!book)
    return Response.json(
      { error: { code: 'NOT_FOUND', message: 'Libro non trovato.' } },
      { status: 404 },
    );
  if (match?.[2] && method === 'PUT') {
    const data = await new Response(init?.body).arrayBuffer();
    sessionStorage.setItem(`fake-cover-${book.id}`, String(data.byteLength));
    write(
      books.map((item) => (item.id === book.id ? { ...item, coverPath: `${book.id}.jpg` } : item)),
    );
    return Response.json({ saved: true });
  }
  if (method === 'DELETE') {
    write(books.filter((item) => item.id !== book.id));
    return new Response(null, { status: 204 });
  }
  if (method === 'PATCH') {
    const changes = JSON.parse(init?.body as string) as { mode?: FakeBook['mode'] };
    const updated = {
      ...book,
      ...changes,
      chapters: changes.mode
        ? book.chapters.map((chapter) => ({ ...chapter, status: 'pending' as const }))
        : book.chapters,
    };
    write(books.map((item) => (item.id === book.id ? updated : item)));
    return Response.json({ book: detail(updated) });
  }
  return Response.json({ book: detail(book) });
};

// Il banco serve book.html per /library/<id> e /library/<id>/read: l'id è nell'indirizzo.
const route = /^\/library\/([\w-]+)(\/read)?/.exec(window.location.pathname);
const requested = new URLSearchParams(window.location.search).get('c');
mount(
  route?.[1] && route[2] ? (
    <ReaderPage
      bookId={route[1]}
      requestedChapter={requested === null ? null : Number(requested)}
    />
  ) : route?.[1] ? (
    <BookPage bookId={route[1]} />
  ) : (
    <LibraryPage />
  ),
);
