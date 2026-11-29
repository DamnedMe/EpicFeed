/**
 * Lettura di un EPUB sul PC (ADR 0022): metadati, indice, capitoli e testo.
 * Il file non esce dal PC: a EpicFeed arrivano solo titolo, capitoli e il
 * feed che Claude genera. I file protetti da DRM vengono rifiutati.
 *
 * Nessuna libreria XML: l'EPUB usa un sottoinsieme regolare di XML (OPF, NCX,
 * XHTML) e servono pochi elementi, letti con espressioni mirate.
 */
import { posix } from 'node:path';
import yauzl from 'yauzl';

/** Voce di testo dell'EPUB (XML, XHTML, NCX) letta in memoria. */
type Entries = ReadonlyMap<string, Buffer>;

/** Massimo di una singola voce decompressa e del totale (difesa dagli zip "bomba"). */
const MAX_ENTRY_BYTES = 20 * 1024 * 1024;
const MAX_TOTAL_BYTES = 400 * 1024 * 1024;

/** Algoritmi di `encryption.xml` che non sono DRM ma offuscamento dei font. */
const FONT_OBFUSCATION = ['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC'];

/** Capitolo di un EPUB: titolo e documenti dello spine che lo compongono. */
export interface EpubChapter {
  readonly title: string;
  /** Primo documento del capitolo, relativo alla radice dello zip. */
  readonly href: string;
  /** Tutti i documenti del capitolo, in ordine. */
  readonly documents: readonly string[];
}

/** EPUB aperto. */
export interface EpubBook {
  readonly title: string | null;
  readonly author: string | null;
  readonly language: string | null;
  readonly chapters: readonly EpubChapter[];
  /** Immagine di copertina, se l'EPUB la dichiara. */
  readonly cover: { readonly data: Buffer; readonly type: 'jpg' | 'png' | 'webp' } | null;
  /** Testo del capitolo (paragrafi separati da una riga vuota). */
  readText(chapter: EpubChapter): string;
}

/**
 * Apre un EPUB già letto in memoria.
 *
 * @param data - Contenuto del file.
 * @returns Metadati, capitoli e lettore del testo.
 * @throws Error con un messaggio per lo studente se il file non è un EPUB valido o ha il DRM.
 */
export async function openEpub(data: Buffer): Promise<EpubBook> {
  const entries = await readEntries(data);
  if (entries.has('META-INF/rights.xml') || hasDrm(entries.get('META-INF/encryption.xml'))) {
    throw new Error('Questo EPUB è protetto da DRM: EpicFeed legge solo libri senza protezione.');
  }
  const container = text(entries, 'META-INF/container.xml');
  const opfPath = attribute(container.match(/<rootfile\b[^>]*>/i)?.[0] ?? '', 'full-path');
  if (!opfPath) throw new Error("L'EPUB non indica il suo indice (container.xml).");
  const opf = text(entries, opfPath);
  const base = posix.dirname(opfPath);
  const resolve = (href: string) =>
    posix.normalize(posix.join(base, decodeURIComponent(href.split('#')[0] ?? '')));

  const manifest = new Map<string, { href: string; type: string; properties: string }>();
  for (const tag of opf.match(/<item\b[^>]*>/gi) ?? []) {
    const id = attribute(tag, 'id');
    const href = attribute(tag, 'href');
    if (id && href) {
      manifest.set(id, {
        href: resolve(href),
        type: attribute(tag, 'media-type') ?? '',
        properties: attribute(tag, 'properties') ?? '',
      });
    }
  }
  const spine = (opf.match(/<itemref\b[^>]*>/gi) ?? [])
    .map((tag) => manifest.get(attribute(tag, 'idref') ?? '')?.href)
    .filter((href): href is string => href !== undefined && entries.has(href));
  if (spine.length === 0) throw new Error("L'EPUB non ha capitoli leggibili.");

  const toc = readToc(entries, manifest, opf);
  const chapters = buildChapters(spine, toc, entries);

  return {
    title: element(opf, 'dc:title'),
    author: element(opf, 'dc:creator'),
    language: element(opf, 'dc:language')?.slice(0, 2).toLowerCase() ?? null,
    chapters,
    cover: findCover(entries, manifest, opf),
    readText: (chapter) =>
      chapter.documents
        .map((doc) => xhtmlToText(entries.get(doc)?.toString('utf8') ?? ''))
        .filter((part) => part.length > 0)
        .join('\n\n'),
  };
}

/**
 * Legge in memoria le voci dello zip, con tetti di dimensione.
 *
 * @param data - Contenuto del file.
 * @returns Le voci per percorso.
 */
function readEntries(data: Buffer): Promise<Map<string, Buffer>> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(data, { lazyEntries: true }, (error, zip) => {
      if (error) {
        reject(new Error('Il file non è un EPUB valido.'));
        return;
      }
      const entries = new Map<string, Buffer>();
      let total = 0;
      zip.on('entry', (entry: yauzl.Entry) => {
        if (entry.fileName.endsWith('/')) {
          zip.readEntry();
          return;
        }
        total += entry.uncompressedSize;
        if (entry.uncompressedSize > MAX_ENTRY_BYTES || total > MAX_TOTAL_BYTES) {
          reject(new Error("L'EPUB è troppo grande una volta aperto."));
          zip.close();
          return;
        }
        zip.openReadStream(entry, (streamError, stream) => {
          if (streamError) {
            reject(new Error('Il file non è un EPUB valido.'));
            return;
          }
          const chunks: Buffer[] = [];
          stream.on('data', (chunk: Buffer) => chunks.push(chunk));
          stream.on('end', () => {
            entries.set(entry.fileName, Buffer.concat(chunks));
            zip.readEntry();
          });
          stream.on('error', () => {
            reject(new Error('Il file non è un EPUB valido.'));
          });
        });
      });
      zip.on('end', () => {
        resolve(entries);
      });
      zip.on('error', () => {
        reject(new Error('Il file non è un EPUB valido.'));
      });
      zip.readEntry();
    });
  });
}

/** `true` se `encryption.xml` cifra qualcosa oltre ai font (offuscamento, non DRM). */
function hasDrm(encryption: Buffer | undefined): boolean {
  if (!encryption) return false;
  const methods = encryption.toString('utf8').match(/<(?:\w+:)?EncryptionMethod\b[^>]*>/gi) ?? [];
  return methods.some((tag) => !FONT_OBFUSCATION.includes(attribute(tag, 'Algorithm') ?? ''));
}

/** Testo di una voce, oppure errore leggibile. */
function text(entries: Entries, path: string): string {
  const entry = entries.get(path);
  if (!entry) throw new Error(`Nell'EPUB manca ${path}.`);
  return entry.toString('utf8');
}

/**
 * Valore di un attributo in un tag.
 *
 * @param tag - Tag di apertura.
 * @param name - Nome dell'attributo.
 * @returns Il valore decodificato, oppure `null`.
 */
export function attribute(tag: string, name: string): string | null {
  const match = new RegExp(
    `\\s${name.replace(/[-:]/g, '\\$&')}\\s*=\\s*("([^"]*)"|'([^']*)')`,
    'i',
  ).exec(tag);
  const value = match?.[2] ?? match?.[3];
  return value === undefined ? null : decodeEntities(value);
}

/** Testo del primo elemento con quel nome (es. `dc:title`), oppure `null`. */
function element(xml: string, name: string): string | null {
  const match = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i').exec(xml);
  const value = match?.[1]
    ? decodeEntities(match[1].replace(/<[^>]+>/g, ''))
        .replace(/\s+/g, ' ')
        .trim()
    : '';
  return value === '' ? null : value;
}

/** Voce dell'indice: titolo e documento. */
interface TocEntry {
  readonly title: string;
  readonly href: string;
}

/**
 * Indice di primo livello: dal documento `nav` (EPUB 3) o dal `toc.ncx` (EPUB 2).
 */
function readToc(
  entries: Entries,
  manifest: ReadonlyMap<string, { href: string; type: string; properties: string }>,
  opf: string,
): TocEntry[] {
  const nav = [...manifest.values()].find((item) => item.properties.split(/\s+/).includes('nav'));
  if (nav && entries.has(nav.href)) {
    const html = entries.get(nav.href)?.toString('utf8') ?? '';
    const tocNav =
      /<nav\b[^>]*epub:type\s*=\s*["'][^"']*toc[^"']*["'][^>]*>([\s\S]*?)<\/nav>/i.exec(
        html,
      )?.[1] ?? '';
    const navBase = posix.dirname(nav.href);
    const found = topLevelLinks(tocNav).map(({ title, href }) => ({
      title,
      href: posix.normalize(posix.join(navBase, decodeURIComponent(href.split('#')[0] ?? ''))),
    }));
    if (found.length > 0) return found;
  }
  const ncxId = attribute(/<spine\b[^>]*>/i.exec(opf)?.[0] ?? '', 'toc');
  const ncx =
    (ncxId ? manifest.get(ncxId) : undefined) ??
    [...manifest.values()].find((item) => item.type === 'application/x-dtbncx+xml');
  if (!ncx || !entries.has(ncx.href)) return [];
  const xml = entries.get(ncx.href)?.toString('utf8') ?? '';
  const ncxBase = posix.dirname(ncx.href);
  return topLevelNavPoints(xml).map(({ title, href }) => ({
    title,
    href: posix.normalize(posix.join(ncxBase, decodeURIComponent(href.split('#')[0] ?? ''))),
  }));
}

/**
 * Collegamenti del primo livello di una lista annidata `<ol><li><a>`.
 *
 * @param html - Contenuto del `nav` dell'indice.
 * @returns Titolo e destinazione di ogni voce di primo livello.
 */
function topLevelLinks(html: string): { title: string; href: string }[] {
  const result: { title: string; href: string }[] = [];
  let depth = 0;
  for (const token of html.matchAll(/<(\/?)(ol|ul)\b[^>]*>|<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    if (token[2]) {
      depth += token[1] === '/' ? -1 : 1;
      continue;
    }
    const href = attribute(`<a ${token[3] ?? ''}>`, 'href');
    const title = cleanText(token[4] ?? '');
    if (depth <= 1 && href && title) result.push({ title, href });
  }
  return result;
}

/**
 * `navPoint` di primo livello di un `toc.ncx`.
 *
 * @param xml - Contenuto del file NCX.
 * @returns Titolo e destinazione di ogni voce di primo livello.
 */
function topLevelNavPoints(xml: string): { title: string; href: string }[] {
  const result: { title: string; href: string }[] = [];
  let depth = 0;
  for (const token of xml.matchAll(
    /<(\/?)navPoint\b[^>]*>|<text>([\s\S]*?)<\/text>|<content\b([^>]*)\/?>/gi,
  )) {
    if (
      token[0].toLowerCase().startsWith('<navpoint') ||
      token[0].toLowerCase().startsWith('</navpoint')
    ) {
      depth += token[1] === '/' ? -1 : 1;
      if (token[1] !== '/' && depth === 1) result.push({ title: '', href: '' });
      continue;
    }
    const current = result.at(-1);
    if (!current || depth !== 1) continue;
    if (token[2] !== undefined && current.title === '') current.title = cleanText(token[2]);
    if (token[3] !== undefined && current.href === '')
      current.href = attribute(`<c ${token[3]}>`, 'src') ?? '';
  }
  return result.filter((entry) => entry.title !== '' && entry.href !== '');
}

/**
 * Capitoli dall'indice: ogni voce comincia dal suo documento e prende i
 * documenti dello spine fino alla voce successiva. Senza indice, un capitolo
 * per documento con il primo titolo trovato.
 */
function buildChapters(
  spine: readonly string[],
  toc: readonly TocEntry[],
  entries: Entries,
): EpubChapter[] {
  const starts: { index: number; title: string }[] = [];
  for (const entry of toc) {
    const index = spine.indexOf(entry.href);
    if (index >= 0 && !starts.some((start) => start.index === index))
      starts.push({ index, title: entry.title });
  }
  starts.sort((a, b) => a.index - b.index);
  if (starts.length === 0) {
    return spine
      .map((href, i) => ({
        title:
          firstHeading(entries.get(href)?.toString('utf8') ?? '') ?? `Sezione ${String(i + 1)}`,
        href,
        documents: [href],
      }))
      .filter(
        (chapter) => xhtmlToText(entries.get(chapter.href)?.toString('utf8') ?? '').length > 0,
      );
  }
  // I documenti prima della prima voce (copertina, frontespizio) restano fuori.
  return starts.map((start, i) => {
    const end = starts[i + 1]?.index ?? spine.length;
    const documents = spine.slice(start.index, end);
    return { title: start.title.slice(0, 300), href: documents[0] ?? '', documents };
  });
}

/** Primo titolo `h1`–`h3` di un documento. */
function firstHeading(html: string): string | null {
  const match = /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(html);
  const title = match ? cleanText(match[1] ?? '') : '';
  return title === '' ? null : title.slice(0, 300);
}

/** Immagine di copertina dichiarata nell'OPF (EPUB 3 `cover-image` o EPUB 2 `meta name="cover"`). */
function findCover(
  entries: Entries,
  manifest: ReadonlyMap<string, { href: string; type: string; properties: string }>,
  opf: string,
): EpubBook['cover'] {
  const byProperty = [...manifest.values()].find((item) =>
    item.properties.split(/\s+/).includes('cover-image'),
  );
  const metaTag = (opf.match(/<meta\b[^>]*>/gi) ?? []).find(
    (tag) => attribute(tag, 'name') === 'cover',
  );
  const byMeta = metaTag ? manifest.get(attribute(metaTag, 'content') ?? '') : undefined;
  const item = byProperty ?? byMeta;
  const type =
    item?.type === 'image/jpeg'
      ? 'jpg'
      : item?.type === 'image/png'
        ? 'png'
        : item?.type === 'image/webp'
          ? 'webp'
          : null;
  const data = item ? entries.get(item.href) : undefined;
  return data && type ? { data, type } : null;
}

/**
 * Testo leggibile di un documento XHTML: paragrafi e titoli separati da una
 * riga vuota, senza script, stili e note a margine.
 *
 * @param html - Documento.
 * @returns Il testo.
 */
export function xhtmlToText(html: string): string {
  const body = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html;
  return decodeEntities(
    body
      .replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|h[1-6]|li|blockquote|pre|tr|section|figcaption)>/gi, '\n\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t\u00A0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Testo su una riga, senza tag. */
function cleanText(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Decodifica le entità XML e HTML più comuni e quelle numeriche. */
function decodeEntities(value: string): string {
  const named: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
  };
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code.startsWith('#x') || code.startsWith('#X'))
      return String.fromCodePoint(parseInt(code.slice(2), 16));
    if (code.startsWith('#')) return String.fromCodePoint(parseInt(code.slice(1), 10));
    return named[code.toLowerCase()] ?? whole;
  });
}
