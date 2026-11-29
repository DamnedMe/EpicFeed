import { describe, expect, it } from 'vitest';
import {
  BOOK_LIMITS,
  bookProgress,
  filterBooks,
  nextChapterToProcess,
  normalizeBook,
  normalizeChapters,
  type BookDraft,
  type ChapterStatus,
} from './book.js';
import { typographicCover, COVER_PALETTE } from './cover.js';

const fingerprint = 'a'.repeat(64);

/** Libro PDF valido di tre capitoli. */
function pdfBook(overrides: { [K in keyof BookDraft]?: BookDraft[K] | undefined } = {}): BookDraft {
  const book: Record<string, unknown> = {
    title: '  Basi di   dati relazionali ',
    format: 'pdf',
    mode: 'study',
    clipLength: 'short',
    pageCount: 120,
    fileBytes: 1_000_000,
    fingerprint,
    chapters: [
      { position: 0, title: 'Introduzione', pageStart: 1, pageEnd: 20, included: true },
      { position: 1, title: 'Il modello relazionale', pageStart: 20, pageEnd: 70, included: true },
      { position: 2, title: 'SQL', pageStart: 71, pageEnd: 120, included: false },
    ],
    ...overrides,
  };
  return Object.fromEntries(
    Object.entries(book).filter(([, value]) => value !== undefined),
  ) as unknown as BookDraft;
}

describe('normalizeBook', () => {
  it('compatta il titolo e accetta capitoli che condividono una pagina', () => {
    const book = normalizeBook(pdfBook({ author: '  ' }));
    expect(book.title).toBe('Basi di dati relazionali');
    expect(book.author).toBeUndefined();
    expect(book.chapters).toHaveLength(3);
  });

  it("tiene l'autore e accetta un EPUB senza pagine", () => {
    const book = normalizeBook(
      pdfBook({
        format: 'epub',
        author: 'E. F.  Codd',
        pageCount: undefined,
        chapters: [{ position: 0, title: 'Uno', href: 'ch1.xhtml', included: true }],
      }),
    );
    expect(book.author).toBe('E. F. Codd');
    expect(book.chapters[0]).toEqual({
      position: 0,
      title: 'Uno',
      href: 'ch1.xhtml',
      included: true,
    });
  });

  it.each([
    ['impronta non valida', { fingerprint: 'xyz' }, 'INVALID_HASH'],
    ['dimensione zero', { fileBytes: 0 }, 'INVALID_CONTENT'],
    ['file troppo grande', { fileBytes: BOOK_LIMITS.fileBytes + 1 }, 'LIMIT_REACHED'],
    ['PDF senza pagine', { pageCount: undefined }, 'INVALID_CONTENT'],
    ['PDF con troppe pagine', { pageCount: BOOK_LIMITS.pages + 1 }, 'INVALID_CONTENT'],
    ['titolo vuoto', { title: '   ' }, 'INVALID_TEXT'],
  ] as const)('rifiuta: %s', (_name, overrides, code) => {
    expect(() => normalizeBook(pdfBook(overrides))).toThrow(expect.objectContaining({ code }));
  });
});

describe('normalizeChapters', () => {
  it.each([
    ['nessun capitolo', 'pdf', [], 'INVALID_CONTENT'],
    [
      'nessuno incluso',
      'pdf',
      [{ position: 0, title: 'A', pageStart: 1, pageEnd: 2, included: false }],
      'INVALID_CONTENT',
    ],
    [
      'posizioni fuori ordine',
      'pdf',
      [{ position: 1, title: 'A', pageStart: 1, pageEnd: 2, included: true }],
      'INVALID_CONTENT',
    ],
    [
      'pagine invertite',
      'pdf',
      [{ position: 0, title: 'A', pageStart: 5, pageEnd: 2, included: true }],
      'INVALID_CONTENT',
    ],
    [
      'oltre il PDF',
      'pdf',
      [{ position: 0, title: 'A', pageStart: 1, pageEnd: 999, included: true }],
      'INVALID_CONTENT',
    ],
    ['pagine mancanti', 'pdf', [{ position: 0, title: 'A', included: true }], 'INVALID_CONTENT'],
    [
      'EPUB senza documento',
      'epub',
      [{ position: 0, title: 'A', href: ' ', included: true }],
      'INVALID_CONTENT',
    ],
  ] as const)('rifiuta: %s', (_name, format, chapters, code) => {
    expect(() => normalizeChapters(format, chapters, 100)).toThrow(
      expect.objectContaining({ code }),
    );
  });

  it('rifiuta capitoli che tornano indietro', () => {
    expect(() =>
      normalizeChapters(
        'pdf',
        [
          { position: 0, title: 'A', pageStart: 1, pageEnd: 10, included: true },
          { position: 1, title: 'B', pageStart: 5, pageEnd: 12, included: true },
        ],
        100,
      ),
    ).toThrow(expect.objectContaining({ code: 'INVALID_CONTENT' }));
  });

  it('rifiuta più capitoli del limite', () => {
    const chapters = Array.from({ length: BOOK_LIMITS.chapters + 1 }, (_, position) => ({
      position,
      title: `Cap ${String(position)}`,
      href: `c${String(position)}.xhtml`,
      included: true,
    }));
    expect(() => normalizeChapters('epub', chapters)).toThrow(
      expect.objectContaining({ code: 'LIMIT_REACHED' }),
    );
  });
});

describe('avanzamento', () => {
  const chapter = (position: number, status: ChapterStatus, included = true) => ({
    position,
    status,
    included,
  });

  it('conta solo i capitoli inclusi', () => {
    expect(bookProgress([chapter(0, 'pending'), chapter(1, 'pending', false)])).toEqual({
      ready: 0,
      total: 1,
      failed: 0,
      status: 'new',
    });
    expect(
      bookProgress([chapter(0, 'ready'), chapter(1, 'error'), chapter(2, 'ready', false)]),
    ).toEqual({
      ready: 1,
      total: 2,
      failed: 1,
      status: 'processing',
    });
    expect(bookProgress([chapter(0, 'ready'), chapter(1, 'pending', false)]).status).toBe('ready');
  });

  it('elabora prima i capitoli mai provati, poi quelli falliti', () => {
    expect(
      nextChapterToProcess([chapter(2, 'pending'), chapter(0, 'error'), chapter(1, 'ready')])
        ?.position,
    ).toBe(2);
    expect(
      nextChapterToProcess([chapter(1, 'error'), chapter(0, 'pending', false)])?.position,
    ).toBe(1);
    expect(nextChapterToProcess([chapter(0, 'ready')])).toBeUndefined();
  });
});

describe('libreria', () => {
  it('filtra per modalità', () => {
    const books = [{ mode: 'study' as const }, { mode: 'read' as const }];
    expect(filterBooks(books, 'all')).toHaveLength(2);
    expect(filterBooks(books, 'read')).toEqual([{ mode: 'read' }]);
  });

  it('sceglie sempre la stessa copertina tipografica per lo stesso titolo', () => {
    const cover = typographicCover('Algoritmi in pratica');
    expect(typographicCover('ALGORITMI IN PRATICA')).toEqual(cover);
    expect(COVER_PALETTE).toContainEqual(cover);
    const colors = new Set(
      ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((t) => typographicCover(t).background),
    );
    expect(colors.size).toBeGreaterThan(1);
  });
});
