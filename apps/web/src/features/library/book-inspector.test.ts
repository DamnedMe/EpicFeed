import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import {
  PDFJS_VERSION,
  detectFormat,
  inspectEpub,
  sha256,
  titleFromName,
  unzipEpub,
} from './book-inspector';

/** EPUB minimo con indice EPUB 3 e copertina. */
function epub(extra: Record<string, Uint8Array> = {}): Uint8Array {
  return zipSync({
    mimetype: strToU8('application/epub+zip'),
    'META-INF/container.xml': strToU8(
      '<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>',
    ),
    'OEBPS/content.opf': strToU8(
      '<package><metadata><dc:title>Il libro dei grafi</dc:title><dc:creator>Grace Hopper</dc:creator></metadata><manifest><item id="a" href="a.xhtml"/><item id="b" href="b.xhtml"/><item id="nav" href="nav.xhtml" properties="nav"/><item id="c" href="c.png" media-type="image/png" properties="cover-image"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>',
    ),
    'OEBPS/nav.xhtml': strToU8(
      '<nav epub:type="toc"><ol><li><a href="a.xhtml">Uno</a></li><li><a href="b.xhtml">Due</a></li></ol></nav>',
    ),
    'OEBPS/a.xhtml': strToU8(
      '<body><p>Il grafo è un insieme di nodi che sono collegati.</p></body>',
    ),
    'OEBPS/b.xhtml': strToU8('<body><p>Il cammino minimo per una visita.</p></body>'),
    'OEBPS/c.png': new Uint8Array([0x89, 0x50]),
    ...extra,
  });
}

const common = {
  fileName: 'grafi.epub',
  format: 'epub' as const,
  fileBytes: 1000,
  fingerprint: 'a'.repeat(64),
  fallbackTitle: 'grafi',
};

describe('inspectEpub', () => {
  it('legge titolo, capitoli, lingua dal testo e copertina ridisegnata', async () => {
    const drawCover = vi.fn(() => Promise.resolve(new Blob(['jpeg'], { type: 'image/jpeg' })));
    const book = await inspectEpub(epub(), common, drawCover);
    expect(book).toMatchObject({
      title: 'Il libro dei grafi',
      author: 'Grace Hopper',
      language: 'it',
      pageCount: null,
      chapters: [
        { position: 0, title: 'Uno', href: 'OEBPS/a.xhtml', included: true },
        { position: 1, title: 'Due', href: 'OEBPS/b.xhtml', included: true },
      ],
    });
    expect(book.cover?.type).toBe('image/jpeg');
    expect(drawCover).toHaveBeenCalledOnce();
  });

  it('senza copertina disegnabile resta quella tipografica', async () => {
    const book = await inspectEpub(epub(), common, () => Promise.reject(new Error('no')));
    expect(book.cover).toBeNull();
  });

  it('rifiuta zip rotti e voci troppo grandi', async () => {
    await expect(unzipEpub(new Uint8Array([0x50, 0x4b, 1, 2]))).rejects.toThrow(/EPUB valido/);
    await expect(
      unzipEpub(epub({ 'OEBPS/big.bin': new Uint8Array(21 * 1024 * 1024) })),
    ).rejects.toThrow(/troppo grande/);
  });
});

describe('supporto', () => {
  it('riconosce il formato dal contenuto', () => {
    expect(detectFormat(strToU8('%PDF-1.7'))).toBe('pdf');
    expect(detectFormat(epub())).toBe('epub');
    expect(detectFormat(strToU8('ciao'))).toBeNull();
  });

  it('ricava un titolo dal nome del file', () => {
    expect(titleFromName('algoritmi_in-pratica.pdf')).toBe('algoritmi in pratica');
    expect(titleFromName('.pdf')).toBe('Libro');
  });

  it('calcola la stessa impronta del server MCP', async () => {
    expect(await sha256(strToU8('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('la versione di pdf.js coincide con il pacchetto copiato al build', () => {
    const require = createRequire(import.meta.url);
    const pkg = JSON.parse(readFileSync(require.resolve('pdfjs-dist/package.json'), 'utf8')) as {
      version: string;
    };
    expect(PDFJS_VERSION).toBe(pkg.version);
  });
});
