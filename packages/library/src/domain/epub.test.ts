import { describe, expect, it } from 'vitest';
import { attribute, joinPath, parseEpub, xhtmlToText } from './epub.js';

const encoder = new TextEncoder();

/** EPUB decompresso da testi (le immagini come byte). */
function entries(files: Record<string, string | Uint8Array>): Map<string, Uint8Array> {
  return new Map(
    Object.entries(files).map(([path, value]) => [
      path,
      typeof value === 'string' ? encoder.encode(value) : value,
    ]),
  );
}

const container =
  '<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>';
const documents = {
  'OEBPS/text/ch1.xhtml':
    '<html><body><h1>Capitolo 1 &amp; grafi</h1><p>Un grafo è un insieme di nodi&nbsp;e archi.</p><script>x()</script></body></html>',
  'OEBPS/text/ch1b.xhtml': '<html><body><p>Visita in ampiezza.</p></body></html>',
  'OEBPS/text/ch2.xhtml': '<html><body><h2>Capitolo 2</h2><p>Dijkstra.</p></body></html>',
};
const spine = '<itemref idref="c1"/><itemref idref="c1b"/><itemref idref="c2"/>';
const items =
  '<item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/><item id="c1b" href="text/ch1b.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>';
const metadata =
  '<metadata><dc:title>Il libro dei grafi</dc:title><dc:creator>Grace Hopper</dc:creator><dc:language>it-IT</dc:language>';

describe('parseEpub', () => {
  it('EPUB 3: indice dal nav di primo livello, capitoli su più documenti, copertina', () => {
    const book = parseEpub(
      entries({
        'META-INF/container.xml': container,
        'OEBPS/content.opf': `<package>${metadata}</metadata><manifest>${items}<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="cov" href="img/c.png" media-type="image/png" properties="cover-image"/></manifest><spine>${spine}</spine></package>`,
        'OEBPS/nav.xhtml':
          '<html><body><nav epub:type="toc"><ol><li><a href="text/ch1.xhtml">Capitolo 1: grafi</a><ol><li><a href="text/ch1b.xhtml#s">Sotto</a></li></ol></li><li><a href="text/ch2.xhtml">Capitolo 2</a></li></ol></nav></body></html>',
        'OEBPS/img/c.png': new Uint8Array([0x89, 0x50]),
        ...documents,
      }),
    );
    expect(book).toMatchObject({
      title: 'Il libro dei grafi',
      author: 'Grace Hopper',
      language: 'it',
    });
    expect(book.chapters).toEqual([
      {
        title: 'Capitolo 1: grafi',
        href: 'OEBPS/text/ch1.xhtml',
        documents: ['OEBPS/text/ch1.xhtml', 'OEBPS/text/ch1b.xhtml'],
      },
      { title: 'Capitolo 2', href: 'OEBPS/text/ch2.xhtml', documents: ['OEBPS/text/ch2.xhtml'] },
    ]);
    const first = book.chapters[0];
    expect(first && book.readText(first)).toBe(
      'Capitolo 1 & grafi\n\nUn grafo è un insieme di nodi e archi.\n\nVisita in ampiezza.',
    );
    expect(book.cover).toEqual({ data: new Uint8Array([0x89, 0x50]), type: 'png' });
  });

  it('EPUB 2: indice dal toc.ncx e copertina dal meta', () => {
    const book = parseEpub(
      entries({
        'META-INF/container.xml': container,
        'OEBPS/content.opf': `<package>${metadata}<meta name="cover" content="cov"/></metadata><manifest>${items}<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="cov" href="c.jpg" media-type="image/jpeg"/></manifest><spine toc="ncx">${spine}</spine></package>`,
        'OEBPS/toc.ncx':
          '<ncx><navMap><navPoint id="a"><navLabel><text>Uno</text></navLabel><content src="text/ch1.xhtml"/><navPoint id="b"><navLabel><text>Sotto</text></navLabel><content src="text/ch1b.xhtml"/></navPoint></navPoint><navPoint id="c"><navLabel><text>Due</text></navLabel><content src="text/ch2.xhtml#x"/></navPoint></navMap></ncx>',
        'OEBPS/c.jpg': new Uint8Array([0xff, 0xd8]),
        ...documents,
      }),
    );
    expect(book.chapters.map((chapter) => [chapter.title, chapter.documents.length])).toEqual([
      ['Uno', 2],
      ['Due', 1],
    ]);
    expect(book.cover?.type).toBe('jpg');
  });

  it('senza indice: un capitolo per documento con testo, font offuscati ammessi', () => {
    const book = parseEpub(
      entries({
        'META-INF/container.xml':
          "<container><rootfiles><rootfile full-path='content.opf'/></rootfiles></container>",
        'META-INF/encryption.xml':
          '<encryption><enc:EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/></encryption>',
        'content.opf':
          '<package><metadata><meta name="cover" content="img"/></metadata><manifest><item id="cov" href="cover.xhtml"/><item id="a" href="a%20b.xhtml"/><item id="b" href="b.xhtml"/><item id="img" href="c.webp" media-type="image/webp"/><item id="gif" href="g.gif" media-type="image/gif"/></manifest><spine><itemref idref="cov"/><itemref idref="a"/><itemref idref="b"/><itemref idref="manca"/></spine></package>',
        'cover.xhtml': '<html><body><img src="c.webp"/></body></html>',
        'a b.xhtml': '<html><body><h2>Primo &quot;titolo&quot;</h2><p>Uno.</p></body></html>',
        'b.xhtml': '<html><body><p>Due.</p></body></html>',
        'c.webp': new Uint8Array([1]),
      }),
    );
    expect(book).toMatchObject({ title: null, author: null, language: null });
    expect(book.chapters.map((chapter) => [chapter.title, chapter.href])).toEqual([
      ['Primo "titolo"', 'a b.xhtml'],
      ['Sezione 3', 'b.xhtml'],
    ]);
    expect(book.cover?.type).toBe('webp');
  });

  it.each([
    [{ 'META-INF/rights.xml': '<rights/>' }, /DRM/],
    [
      {
        'META-INF/encryption.xml':
          '<encryption><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/></encryption>',
      },
      /DRM/,
    ],
    [{}, /manca META-INF\/container\.xml/],
    [{ 'META-INF/container.xml': '<container/>' }, /container\.xml/],
    [{ 'META-INF/container.xml': container }, /manca OEBPS\/content\.opf/],
    [
      {
        'META-INF/container.xml': container,
        'OEBPS/content.opf': '<package><manifest/><spine/></package>',
      },
      /capitoli leggibili/,
    ],
  ])('spiega cosa non va (%#)', (files, message) => {
    expect(() => parseEpub(entries(files))).toThrow(message);
  });
});

describe('supporto', () => {
  it('xhtmlToText tiene i paragrafi e toglie script e stili', () => {
    expect(
      xhtmlToText(
        '<html><head><style>p{}</style></head><body><p>Uno&nbsp;due &#233; &#x41; &unknown;</p><br/><li>a</li></body></html>',
      ),
    ).toBe('Uno due é A &unknown;\n\na');
    expect(xhtmlToText('<p>senza body</p>')).toBe('senza body');
  });

  it('attribute legge apici singoli e doppi', () => {
    expect(attribute('<item id="c1" href=\'a.xhtml\'>', 'href')).toBe('a.xhtml');
    expect(attribute('<x epub:type="toc">', 'epub:type')).toBe('toc');
    expect(attribute('<item id="c1">', 'href')).toBeNull();
  });

  it('joinPath risolve i percorsi relativi', () => {
    expect(joinPath('OEBPS/text', '../img/a%20b.png#x')).toBe('OEBPS/img/a b.png');
    expect(joinPath('.', './a.xhtml')).toBe('a.xhtml');
    expect(joinPath('a', '%E0%A4%A.xhtml')).toBe('a/%E0%A4%A.xhtml');
  });
});
