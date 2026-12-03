import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { ChapterFeedDraft } from '@epicfeed/library';
import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '../api-client.js';
import { openBookFile } from './book-file.js';
import { BOOK_PROMPT_VERSION } from './prompt.js';
import type { BookFiles, LibraryApi } from './tools.js';
import { CLIP_LENGTHS, registerLibraryTools } from './tools.js';

const bookId = '30000000-0000-4000-8000-000000000003';
const fixture = (name: string) =>
  fileURLToPath(new URL(`../../test/fixtures/${name}`, import.meta.url));

type Book = Awaited<ReturnType<LibraryApi['readBook']>>;

/** Libro come lo restituisce l'API, dal PDF con i segnalibri. */
function storedBook(overrides: Partial<Book> = {}): Book {
  return {
    id: bookId,
    title: 'Heaps and Priority Queues',
    author: 'Ada Lovelace',
    format: 'pdf',
    mode: 'read',
    clipLength: 'short',
    language: 'en',
    pageCount: 5,
    fileBytes: 4588,
    fingerprint: 'a'.repeat(64),
    coverPath: null,
    fileOnServer: false,
    createdAt: '2026-11-29T10:00:00.000Z',
    updatedAt: '2026-11-29T10:00:00.000Z',
    progress: { ready: 0, total: 3, failed: 0, status: 'new' },
    chapters: [
      {
        id: '40000000-0000-4000-8000-000000000000',
        position: 0,
        title: 'Chapter 1 Heaps',
        pageStart: 1,
        pageEnd: 2,
        included: true,
        status: 'ready',
      },
      {
        id: '40000000-0000-4000-8000-000000000001',
        position: 1,
        title: 'Chapter 2 Priority queues',
        pageStart: 3,
        pageEnd: 3,
        included: true,
        status: 'pending',
      },
    ],
    ...overrides,
  };
}

const quote = 'Line 0 of page 3: the heap property holds for node 0.';

/** Feed in sola lettura valido per il capitolo 1 (pagina 3). */
function readFeed(page = 3): ChapterFeedDraft {
  const passage = (id: string) => ({
    id,
    quote,
    translation: {
      it: 'Riga 0 di pagina 3: la proprietà dello heap vale per il nodo 0.',
      en: quote,
    },
    idea: { it: 'La proprietà vale ovunque.', en: 'The property holds everywhere.' },
    page,
    context: `${quote} Line 1 of page 3: the heap property holds for node 1.`,
  });
  return {
    idea: { it: 'Le code con priorità usano gli heap.', en: 'Priority queues use heaps.' },
    passages: ['a', 'b', 'c'].map(passage),
    cards: [],
    quiz: [],
    concepts: [],
  };
}

async function connect(apiOverrides: Partial<LibraryApi> = {}, found: string | null = null) {
  const api = {
    createBook: vi.fn(() => Promise.resolve({ bookId, created: true })),
    uploadBookCover: vi.fn(() => Promise.resolve()),
    listBooksToProcess: vi.fn(() => Promise.resolve({ books: [] })),
    readBook: vi.fn(() => Promise.resolve(storedBook())),
    saveChapterFeed: vi.fn(() =>
      Promise.resolve({ ready: 2, total: 2, failed: 0, status: 'ready' as const }),
    ),
    reportChapterError: vi.fn(() => Promise.resolve()),
    downloadBookFilePart: vi.fn(() => Promise.reject(new Error('non usato'))),
    ...apiOverrides,
  } satisfies LibraryApi;
  const locator = {
    find: vi.fn(() => Promise.resolve(found)),
    remember: vi.fn(() => Promise.resolve()),
  };
  const saved: { path: string; data: Uint8Array }[] = [];
  const files: BookFiles = {
    open: vi.fn(openBookFile),
    locator,
    saveCopy: vi.fn(async (_book, data: Uint8Array) => {
      // Nei test la «copia sul PC» è il file di prova con lo stesso contenuto.
      const path = fixture('book-outline.pdf');
      saved.push({ path, data });
      return Promise.resolve(path);
    }),
  };
  const server = new McpServer({ name: 'test', version: '1.0.0' });
  registerLibraryTools(server, api, files);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(clientSide);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const content = result.content as { type: string; text?: string }[];
    return {
      isError: result.isError === true,
      text: content.flatMap((c) => (c.text === undefined ? [] : [c.text])).join('\n'),
    };
  };
  return { api, files, locator, client, call, saved };
}

describe('importa_libro', () => {
  it('crea il libro dal PDF con i segnalibri e ricorda il file', async () => {
    const { api, locator, call } = await connect();
    const path = fixture('book-outline.pdf');
    const result = await call('importa_libro', { percorso: path, modalita: 'study', escludi: [2] });
    expect(result.isError).toBe(false);
    expect(result.text).toContain('da studiare (PDF, lingua en)');
    expect(result.text).toContain(`libro_id: ${bookId}`);
    expect(result.text).toContain('Capitoli nel feed: 2 di 3.');
    expect(result.text).toContain('- 2. Chapter 3 Heapsort (pp. 4–5) — escluso');
    expect(api.createBook).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Heaps and Priority Queues',
        author: 'Ada Lovelace',
        format: 'pdf',
        mode: 'study',
        clipLength: 'short',
        language: 'en',
        pageCount: 5,
      }),
    );
    expect(locator.remember).toHaveBeenCalledWith(bookId, path);
    expect(result.text).toContain('Copertina presa dal libro.');
    expect(api.uploadBookCover).toHaveBeenCalledWith(bookId, expect.any(Buffer));
  });

  it('per un PDF senza segnalibri chiede i capitoli e poi li usa', async () => {
    const { api, call } = await connect({
      createBook: vi.fn(() => Promise.resolve({ bookId, created: false })),
    });
    const path = fixture('book-plain.pdf');
    const ask = await call('importa_libro', { percorso: path, modalita: 'read' });
    expect(ask.text).toContain('non ha segnalibri');
    expect(ask.text).toContain('p. 3: Chapter 2 Priority queues');
    expect(api.createBook).not.toHaveBeenCalled();

    const result = await call('importa_libro', {
      percorso: path,
      modalita: 'read',
      lunghezza: 'long',
      lingua: 'it',
      capitoli: [
        { titolo: 'Priority queues', pagina_inizio: 3 },
        { titolo: 'Heaps', pagina_inizio: 1 },
        { titolo: 'Oltre la fine', pagina_inizio: 99 },
      ],
    });
    expect(result.text).toContain('era già in EpicFeed');
    expect(api.uploadBookCover).not.toHaveBeenCalled();
    expect(api.createBook).toHaveBeenCalledWith(
      expect.objectContaining({
        clipLength: 'long',
        language: 'it',
        chapters: [
          { position: 0, title: 'Heaps', pageStart: 1, pageEnd: 2, included: true },
          { position: 1, title: 'Priority queues', pageStart: 3, pageEnd: 5, included: true },
        ],
      }),
    );
  });

  it('crea un libro EPUB e spiega i file che non può leggere', async () => {
    const { api, call } = await connect({
      uploadBookCover: vi.fn(() => Promise.reject(new Error('rete'))),
    });
    const ok = await call('importa_libro', {
      percorso: fixture('book-epub3.epub'),
      modalita: 'read',
    });
    expect(ok.text).toContain('da leggere (EPUB, lingua it)');
    expect(ok.text).not.toContain('Copertina');
    expect(api.createBook).toHaveBeenCalledWith(
      expect.objectContaining({ format: 'epub', language: 'it' }),
    );
    const drm = await call('importa_libro', {
      percorso: fixture('book-drm.epub'),
      modalita: 'read',
    });
    expect(drm).toMatchObject({ isError: true });
    expect(drm.text).toContain('DRM');
  });

  it('riporta gli errori dell’API', async () => {
    const { call } = await connect({
      createBook: vi.fn(() =>
        Promise.reject(new ApiRequestError(409, 'LIMIT_REACHED', 'Hai già 300 libri.')),
      ),
    });
    const result = await call('importa_libro', {
      percorso: fixture('book-outline.pdf'),
      modalita: 'read',
    });
    expect(result).toEqual({ isError: true, text: 'Hai già 300 libri.' });
  });
});

describe('libri_da_elaborare', () => {
  it('dice quando non c’è nulla da fare', async () => {
    const { call } = await connect();
    expect((await call('libri_da_elaborare')).text).toContain('Tutti i libri sono pronti');
  });

  it('elenca i libri con il prossimo capitolo', async () => {
    const book = storedBook();
    const [, nextChapter] = book.chapters;
    if (!nextChapter) throw new Error('manca il capitolo');
    const { call } = await connect({
      listBooksToProcess: vi.fn(() =>
        Promise.resolve({
          books: [
            {
              book,
              progress: { ready: 1, total: 2, failed: 1, status: 'processing' as const },
              nextChapter,
            },
          ],
        }),
      ),
    });
    const result = await call('libri_da_elaborare');
    expect(result.text).toContain(
      `- "Heaps and Priority Queues" (da leggere): 1 di 2 capitoli pronti, 1 non riusciti. Prossimo: 1. Chapter 2 Priority queues — libro_id: ${bookId}`,
    );
  });
});

describe('leggi_capitolo e salva_feed_capitolo', () => {
  it('legge il prossimo capitolo dal file e lo salva dopo il controllo', async () => {
    const { api, locator, call } = await connect({}, fixture('book-outline.pdf'));
    const read = await call('leggi_capitolo', { libro_id: bookId });
    expect(read.isError).toBe(false);
    expect(read.text).toContain('capitolo: 1 · modalita: read · lunghezza: short');
    expect(read.text).toContain('Capitolo 1: Chapter 2 Priority queues, pagine 3–3');
    expect(read.text).toContain('[p. 3]');
    expect(read.text).not.toContain('[p. 4]');
    expect(read.text).toContain(BOOK_PROMPT_VERSION);
    expect(locator.find).toHaveBeenCalledWith(expect.objectContaining({ id: bookId }), undefined);

    // Pagina fuori dal capitolo: fermato dal controllo locale, l'API non viene chiamata.
    const wrong = await call('salva_feed_capitolo', {
      libro_id: bookId,
      capitolo: 1,
      modalita: 'read',
      feed: readFeed(4),
    });
    expect(wrong.isError).toBe(true);
    expect(wrong.text).toContain('Il feed non è stato salvato');
    expect(api.saveChapterFeed).not.toHaveBeenCalled();

    const saved = await call('salva_feed_capitolo', {
      libro_id: bookId,
      capitolo: 1,
      modalita: 'read',
      feed: readFeed(),
    });
    expect(saved.text).toContain('Capitolo 1 salvato (3 passaggi, 0 schede, 0 domande)');
    expect(saved.text).toContain('Il libro è completo.');
    expect(api.saveChapterFeed).toHaveBeenCalledWith(bookId, 1, {
      promptVersion: BOOK_PROMPT_VERSION,
      mode: 'read',
      feed: readFeed(),
    });
  });

  it('chiede il percorso quando non trova il file', async () => {
    const { call } = await connect();
    const result = await call('leggi_capitolo', { libro_id: bookId, capitolo: 0 });
    expect(result.isError).toBe(true);
    expect(result.text).toContain('Non trovo sul PC il file di "Heaps and Priority Queues"');
    expect(result.text).toContain('richiama leggi_capitolo con percorso');
    expect(result.text).toContain('Carica il file');
  });

  it('scarica dal server il file caricato dal telefono, lo salva sul PC e lo legge', async () => {
    const data = new Uint8Array(await readFile(fixture('book-outline.pdf')));
    const fingerprint = createHash('sha256').update(data).digest('hex');
    const downloadBookFilePart = vi.fn((_id: string, part: number) =>
      Promise.resolve(data.subarray(part * 4 * 1024 * 1024, (part + 1) * 4 * 1024 * 1024)),
    );
    const { call, saved, locator } = await connect({
      readBook: vi.fn(() =>
        Promise.resolve(
          storedBook({ fileOnServer: true, fileBytes: data.byteLength, fingerprint }),
        ),
      ),
      downloadBookFilePart,
    });
    const read = await call('leggi_capitolo', { libro_id: bookId });
    expect(read.isError).toBe(false);
    expect(read.text).toContain("l'ho scaricato da EpicFeed");
    expect(read.text).toContain('[p. 3]');
    expect(downloadBookFilePart).toHaveBeenCalledWith(bookId, 0);
    expect(saved[0]?.data).toEqual(data);
    expect(locator.remember).toHaveBeenCalledWith(bookId, fixture('book-outline.pdf'));
  });

  it('non usa un file scaricato che non corrisponde al libro', async () => {
    const { call, saved } = await connect({
      readBook: vi.fn(() => Promise.resolve(storedBook({ fileOnServer: true, fileBytes: 3 }))),
      downloadBookFilePart: vi.fn(() => Promise.resolve(new Uint8Array([1, 2, 3]))),
    });
    const result = await call('leggi_capitolo', { libro_id: bookId });
    expect(result.isError).toBe(true);
    expect(result.text).toContain('non corrisponde al libro');
    expect(saved).toHaveLength(0);
  });

  it('dice quando non ci sono capitoli da elaborare', async () => {
    const book = storedBook();
    const { call } = await connect({
      readBook: vi.fn(() =>
        Promise.resolve({
          ...book,
          chapters: book.chapters.map((chapter) => ({ ...chapter, status: 'ready' as const })),
        }),
      ),
    });
    expect((await call('leggi_capitolo', { libro_id: bookId })).text).toContain(
      'non ha capitoli da elaborare',
    );
    expect((await call('leggi_capitolo', { libro_id: bookId, capitolo: 7 })).text).toContain(
      'non ha capitoli da elaborare',
    );
  });

  it('riprende un capitolo non riuscito e salva anche senza averlo letto', async () => {
    const book = storedBook();
    const { api, call } = await connect(
      {
        readBook: vi.fn(() =>
          Promise.resolve({
            ...book,
            chapters: book.chapters.map((chapter) => ({ ...chapter, status: 'error' as const })),
          }),
        ),
        saveChapterFeed: vi.fn(() =>
          Promise.reject(new ApiRequestError(409, 'CONFLICT', 'La modalità è cambiata.')),
        ),
      },
      fixture('book-outline.pdf'),
    );
    expect((await call('leggi_capitolo', { libro_id: bookId })).text).toContain(
      'Capitolo 0: Chapter 1 Heaps, pagine 1–2',
    );
    const result = await call('salva_feed_capitolo', {
      libro_id: bookId,
      capitolo: 5,
      modalita: 'study',
      feed: readFeed(),
    });
    expect(api.saveChapterFeed).toHaveBeenCalled();
    expect(result.text).toContain('Chiama di nuovo leggi_capitolo');
  });

  it('salva un capitolo e indica di passare al successivo', async () => {
    const { call } = await connect({
      saveChapterFeed: vi.fn(() =>
        Promise.resolve({ ready: 1, total: 2, failed: 0, status: 'processing' as const }),
      ),
    });
    const result = await call('salva_feed_capitolo', {
      libro_id: bookId,
      capitolo: 0,
      modalita: 'read',
      feed: readFeed(),
    });
    expect(result.text).toContain('Passa al capitolo successivo');
  });
});

describe('segnala_capitolo ed elabora_libri', () => {
  it('segna un capitolo non elaborabile', async () => {
    const { api, call } = await connect();
    const result = await call('segnala_capitolo', {
      libro_id: bookId,
      capitolo: 1,
      motivo: 'Solo immagini',
    });
    expect(result.text).toContain('Capitolo 1 segnato come non elaborabile');
    expect(api.reportChapterError).toHaveBeenCalledWith(bookId, 1, 'Solo immagini');
  });

  it('offre il prompt per elaborare tutti i libri', async () => {
    const { client } = await connect();
    const prompt = await client.getPrompt({ name: 'elabora_libri' });
    expect((prompt.messages[0]?.content as { text: string }).text).toContain(BOOK_PROMPT_VERSION);
    expect(CLIP_LENGTHS).toEqual(['short', 'medium', 'long']);
  });
});
