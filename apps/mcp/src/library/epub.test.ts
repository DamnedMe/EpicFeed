import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { attribute, xhtmlToText } from '@epicfeed/library';
import { openEpub } from './epub.js';

const fixture = (name: string) =>
  readFileSync(new URL(`../../test/fixtures/${name}`, import.meta.url));

describe('openEpub', () => {
  it('senza indice fa un capitolo per documento con testo, titolato dal primo titolo', async () => {
    const book = await openEpub(fixture('book-notoc.epub'));
    expect(book).toMatchObject({ title: 'Senza indice', author: null, language: null });
    expect(book.chapters.map((chapter) => [chapter.title, chapter.href])).toEqual([
      ['Primo "titolo"', 'a b.xhtml'],
      ['Sezione 3', 'b.xhtml'],
    ]);
    expect(book.readText(book.chapters[1] ?? { title: '', href: '', documents: [] })).toBe(
      'Testo due senza titolo.',
    );
    expect(book.cover?.type).toBe('webp');
  });

  it.each([
    ['book-rights.epub', /DRM/],
    ['book-nocontainer.epub', /container\.xml/],
    ['book-noopf.epub', /manca content\.opf/],
    ['book-nospine.epub', /capitoli leggibili/],
  ])('spiega cosa non va in %s', async (name, message) => {
    await expect(openEpub(fixture(name))).rejects.toThrow(message);
  });
});

describe('xhtmlToText', () => {
  it('tiene i paragrafi, toglie script e stili e decodifica le entità', () => {
    const text = xhtmlToText(
      '<html><head><style>p{}</style></head><body><h1>Titolo &amp; altro</h1><p>Uno&nbsp;due &#233; &#x41;</p><script>x()</script><ul><li>a</li><li>b</li></ul></body></html>',
    );
    expect(text).toContain('Titolo & altro');
    expect(text).toContain('Uno due é A');
    expect(text).not.toContain('x()');
    expect(text).not.toContain('p{}');
    expect(text.split('\n').length).toBeGreaterThanOrEqual(3);
  });
});

describe('attribute', () => {
  it('legge un attributo con apici singoli o doppi', () => {
    expect(attribute('<item id="c1" href=\'a.xhtml\'>', 'href')).toBe('a.xhtml');
    expect(attribute('<item id="c1">', 'href')).toBeNull();
  });
});
