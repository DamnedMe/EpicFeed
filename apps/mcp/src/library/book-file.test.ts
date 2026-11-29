import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  MAX_CHAPTER_CHARS,
  chaptersFromOutline,
  detectFormat,
  fingerprintOf,
  guessLanguage,
  openBookFile,
} from './book-file.js';

const fixture = (name: string) =>
  fileURLToPath(new URL(`../../test/fixtures/${name}`, import.meta.url));

describe('openBookFile con un PDF', () => {
  it('legge metadati, capitoli dai segnalibri, testo con le pagine e copertina', async () => {
    const book = await openBookFile(fixture('book-outline.pdf'));
    expect(book).toMatchObject({
      format: 'pdf',
      title: 'Heaps and Priority Queues',
      author: 'Ada Lovelace',
      pageCount: 5,
      headings: [],
    });
    expect(book.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(book.chapters).toEqual([
      { position: 0, title: 'Chapter 1 Heaps', pageStart: 1, pageEnd: 2, included: true },
      { position: 1, title: 'Chapter 2 Priority queues', pageStart: 3, pageEnd: 3, included: true },
      { position: 2, title: 'Chapter 3 Heapsort', pageStart: 4, pageEnd: 5, included: true },
    ]);
    const chapter = await book.readChapter({ pageStart: 1, pageEnd: 2 });
    expect(chapter.truncated).toBe(false);
    expect(chapter.text).toMatch(/^\[p\. 1\]\nChapter 1 Heaps/);
    expect(chapter.text).toContain('[p. 2]');
    expect(chapter.text).not.toContain('[p. 3]');
    expect(guessLanguage(await book.sample())).toBe('en');
    const cover = await book.cover();
    expect(cover?.type).toBe('jpg');
    expect(cover?.data.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  });

  it('senza segnalibri restituisce la prima riga di ogni pagina', async () => {
    const book = await openBookFile(fixture('book-plain.pdf'));
    expect(book.chapters).toEqual([]);
    expect(book.headings.map((heading) => heading.line)).toEqual([
      'Chapter 1 Heaps',
      'Page 2 continues',
      'Chapter 2 Priority queues',
      'Chapter 3 Heapsort',
      'Page 5 continues',
    ]);
  });

  it('rifiuta un PDF senza testo spiegando che serve l’OCR', async () => {
    await expect(openBookFile(fixture('book-scan.pdf'))).rejects.toThrow(/OCR/);
  });
});

describe('openBookFile con un EPUB', () => {
  it.each(['book-epub3.epub', 'book-epub2.epub'])(
    'legge indice, testo e copertina (%s)',
    async (name) => {
      const book = await openBookFile(fixture(name));
      expect(book).toMatchObject({
        format: 'epub',
        title: 'Il libro dei grafi',
        author: 'Grace Hopper',
        language: 'it',
        pageCount: null,
      });
      expect(book.chapters).toEqual([
        { position: 0, title: 'Capitolo 1: grafi', href: 'OEBPS/text/ch1.xhtml', included: true },
        {
          position: 1,
          title: 'Capitolo 2: cammini',
          href: 'OEBPS/text/ch2.xhtml',
          included: true,
        },
      ]);
      const first = await book.readChapter({ href: 'OEBPS/text/ch1.xhtml' });
      expect(first.text).toContain('Un grafo è un insieme di nodi e archi.');
      expect(first.text).toContain('Continua il capitolo uno');
      expect(first.text).not.toContain('x()');
      expect(first.text).not.toContain('Dijkstra');
      expect(await book.sample()).toContain('Dijkstra');
      expect((await book.cover())?.type).toBe(name === 'book-epub3.epub' ? 'png' : 'jpg');
      await expect(book.readChapter({ href: 'OEBPS/altro.xhtml' })).rejects.toThrow(/cambiato/);
    },
  );

  it('rifiuta un EPUB con il DRM', async () => {
    await expect(openBookFile(fixture('book-drm.epub'))).rejects.toThrow(/DRM/);
  });
});

describe('openBookFile, errori', () => {
  it('spiega quando il file manca o non è un libro', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'epicfeed-book-'));
    await expect(openBookFile(join(dir, 'nessuno.pdf'))).rejects.toThrow(/Non trovo/);
    await writeFile(join(dir, 'note.pdf'), 'solo testo');
    await expect(openBookFile(join(dir, 'note.pdf'))).rejects.toThrow(/non è un PDF né un EPUB/);
    await writeFile(join(dir, 'rotto.pdf'), '%PDF-1.4 rotto');
    await expect(openBookFile(join(dir, 'rotto.pdf'))).rejects.toThrow(/PDF valido/);
    await writeFile(join(dir, 'rotto.epub'), 'PK rotto');
    await expect(openBookFile(join(dir, 'rotto.epub'))).rejects.toThrow(/EPUB valido/);
  });
});

describe('funzioni di supporto', () => {
  it('riconosce il formato dal contenuto', () => {
    expect(detectFormat(Buffer.from('%PDF-1.7'))).toBe('pdf');
    expect(detectFormat(Buffer.from('PK\u0003\u0004....mimetypeapplication/epub+zip'))).toBe(
      'epub',
    );
    expect(detectFormat(Buffer.from('ciao'))).toBeNull();
  });

  it('calcola l’impronta SHA-256', () => {
    expect(fingerprintOf(Buffer.from('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('ricava i capitoli dai segnalibri', () => {
    expect(
      chaptersFromOutline(
        [
          { title: 'A', page: 3 },
          { title: 'B', page: 3 },
          { title: 'C', page: 9 },
        ],
        20,
      ),
    ).toEqual([
      { position: 0, title: 'A', pageStart: 3, pageEnd: 3, included: true },
      { position: 1, title: 'B', pageStart: 3, pageEnd: 8, included: true },
      { position: 2, title: 'C', pageStart: 9, pageEnd: 20, included: true },
    ]);
  });

  it('indovina la lingua', () => {
    expect(guessLanguage('Il nodo della lista che non ha un successivo è per questo la coda')).toBe(
      'it',
    );
    expect(guessLanguage('Der Baum ist nicht leer und die Wurzel hat ein Kind')).toBe('de');
    expect(guessLanguage('12345')).toBe('en');
  });

  it('taglia i capitoli troppo lunghi', () => {
    expect(MAX_CHAPTER_CHARS).toBeGreaterThan(100_000);
  });
});
