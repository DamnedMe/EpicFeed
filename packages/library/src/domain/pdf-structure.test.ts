import { describe, expect, it } from 'vitest';
import type { PdfDocumentLike } from './pdf-structure.js';
import { inspectPdfDocument, looksScanned, pdfPageText } from './pdf-structure.js';

/** Documento finto: testo per pagina e segnalibri come li dà pdf.js. */
function fakePdf(
  pages: readonly string[],
  outline: readonly { title: string; dest: unknown }[] | null,
  info: unknown = { Title: '  Heaps  and queues ', Author: 'Ada', Language: 'en-GB' },
): PdfDocumentLike {
  return {
    numPages: pages.length,
    getMetadata: () => Promise.resolve({ info }),
    getOutline: () => (outline ? Promise.resolve(outline) : Promise.reject(new Error('no'))),
    getDestination: (id) => Promise.resolve(id === 'cap2' ? [{ num: 3, gen: 0 }] : null),
    getPageIndex: (ref) =>
      ref.num === 99 ? Promise.reject(new Error('rotto')) : Promise.resolve(ref.num - 1),
    getPage: (number) =>
      Promise.resolve({
        getTextContent: () =>
          Promise.resolve({
            items: (pages[number - 1] ?? '')
              .split('\n')
              .flatMap((line) => [{ str: line, hasEOL: true }, { type: 'beginMarkedContent' }]),
          }),
        cleanup: () => true,
      }),
  };
}

describe('inspectPdfDocument', () => {
  it('legge metadati, segnalibri ordinati e prima riga di ogni pagina', async () => {
    const info = await inspectPdfDocument(
      fakePdf(
        ['Capitolo 1\nTesto', '  \nab\nPagina due', 'Capitolo 2\nAltro', 'Fine'],
        [
          { title: 'Due', dest: 'cap2' },
          { title: ' Uno ', dest: [0, { name: 'XYZ' }] },
          { title: 'Doppione', dest: [0] },
          { title: 'Mancante', dest: 'manca' },
          { title: 'Rotto', dest: [{ num: 99, gen: 0 }] },
          { title: '   ', dest: [1] },
        ],
      ),
    );
    expect(info).toMatchObject({
      pageCount: 4,
      title: 'Heaps and queues',
      author: 'Ada',
      language: 'en',
      outline: [
        { title: 'Uno', page: 1 },
        { title: 'Due', page: 3 },
      ],
    });
    expect(info.headings.map((heading) => heading.line)).toEqual([
      'Capitolo 1',
      'Pagina due',
      'Capitolo 2',
      'Fine',
    ]);
    expect(info.textChars).toBeGreaterThan(30);
  });

  it('stima il testo dalle prime pagine e tollera metadati e indice assenti', async () => {
    const info = await inspectPdfDocument(fakePdf(['a', 'b', 'c', 'd'], null, null), 2);
    expect(info).toMatchObject({ title: null, author: null, language: null, outline: [] });
    expect(info.headings).toHaveLength(2);
    expect(info.textChars).toBe(4);
    expect(looksScanned(info)).toBe(true);
    expect(looksScanned({ textChars: 1000, pageCount: 2 })).toBe(false);
  });

  it('ignora una lingua non ISO', async () => {
    const info = await inspectPdfDocument(fakePdf(['x'], [], { Language: '12' }));
    expect(info.language).toBeNull();
  });
});

describe('pdfPageText', () => {
  it('unisce le righe con gli a capo del PDF', async () => {
    expect(await pdfPageText(fakePdf(['uno  due\n tre'], []), 1)).toBe('uno due\ntre');
  });
});
