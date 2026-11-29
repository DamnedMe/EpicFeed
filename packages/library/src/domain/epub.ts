/**
 * Struttura di un EPUB (ADR 0022): metadati, indice, capitoli, copertina e
 * testo, da un EPUB già decompresso. Pura e senza dipendenze, così la usano
 * sia il server MCP sul PC (che apre lo zip con `yauzl`) sia il browser
 * (foglio *Nuovo libro*). I file protetti da DRM vengono rifiutati.
 *
 * Nessuna libreria XML: l'EPUB usa un sottoinsieme regolare di XML (OPF, NCX,
 * XHTML) e servono pochi elementi, letti con espressioni mirate.
 */

/** Voci di un EPUB decompresso, per percorso dalla radice dello zip. */
export type EpubEntries = ReadonlyMap<string, Uint8Array>;

/** Tetti di un EPUB decompresso (difesa dagli zip "bomba"): una voce e il totale. */
export const EPUB_LIMITS = { entryBytes: 20 * 1024 * 1024, totalBytes: 400 * 1024 * 1024 } as const;

const decoder = new TextDecoder('utf-8');

/** Testo UTF-8 di una voce (vuoto se manca). */
function utf8(data: Uint8Array | undefined): string {
  return data ? decoder.decode(data) : '';
}

/** Cartella di un percorso dello zip (`a/b/c.xhtml` → `a/b`). */
function dirname(path: string): string {
  const index = path.lastIndexOf('/');
  return index < 0 ? '.' : path.slice(0, index);
}

/**
 * Risolve un `href` relativo a una cartella dello zip, senza ancora e con i
 * segmenti `.` e `..` risolti.
 *
 * @param base - Cartella di partenza (`.` per la radice).
 * @param href - Collegamento come scritto nel file.
 * @returns Il percorso dalla radice dello zip.
 */
export function joinPath(base: string, href: string): string {
  let target = href.split('#')[0] ?? '';
  try {
    target = decodeURIComponent(target);
  } catch {
    // Un `%` isolato resta com'è.
  }
  const parts: string[] = [];
  for (const segment of `${base === '.' ? '' : base}/${target}`.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') parts.pop();
    else parts.push(segment);
  }
  return parts.join('/');
}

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
  readonly cover: { readonly data: Uint8Array; readonly type: 'jpg' | 'png' | 'webp' } | null;
  /** Testo del capitolo (paragrafi separati da una riga vuota). */
  readText(chapter: EpubChapter): string;
}

/**
 * Interpreta un EPUB già decompresso.
 *
 * @param entries - Voci dello zip per percorso (le cartelle escluse).
 * @returns Metadati, capitoli e lettore del testo.
 * @throws Error con un messaggio per lo studente se il file non è un EPUB valido o ha il DRM.
 */
export function parseEpub(entries: EpubEntries): EpubBook {
  if (entries.has('META-INF/rights.xml') || hasDrm(entries.get('META-INF/encryption.xml'))) {
    throw new Error('Questo EPUB è protetto da DRM: EpicFeed legge solo libri senza protezione.');
  }
  const container = text(entries, 'META-INF/container.xml');
  const opfPath = attribute(container.match(/<rootfile\b[^>]*>/i)?.[0] ?? '', 'full-path');
  if (!opfPath) throw new Error("L'EPUB non indica il suo indice (container.xml).");
  const opf = text(entries, opfPath);
  const base = dirname(opfPath);
  const resolve = (href: string) => joinPath(base, href);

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
        .map((doc) => xhtmlToText(utf8(entries.get(doc))))
        .filter((part) => part.length > 0)
        .join('\n\n'),
  };
}

/** `true` se `encryption.xml` cifra qualcosa oltre ai font (offuscamento, non DRM). */
function hasDrm(encryption: Uint8Array | undefined): boolean {
  if (!encryption) return false;
  const methods = utf8(encryption).match(/<(?:\w+:)?EncryptionMethod\b[^>]*>/gi) ?? [];
  return methods.some((tag) => !FONT_OBFUSCATION.includes(attribute(tag, 'Algorithm') ?? ''));
}

/** Testo di una voce, oppure errore leggibile. */
function text(entries: EpubEntries, path: string): string {
  const entry = entries.get(path);
  if (!entry) throw new Error(`Nell'EPUB manca ${path}.`);
  return utf8(entry);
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
  entries: EpubEntries,
  manifest: ReadonlyMap<string, { href: string; type: string; properties: string }>,
  opf: string,
): TocEntry[] {
  const nav = [...manifest.values()].find((item) => item.properties.split(/\s+/).includes('nav'));
  if (nav && entries.has(nav.href)) {
    const html = utf8(entries.get(nav.href));
    const tocNav =
      /<nav\b[^>]*epub:type\s*=\s*["'][^"']*toc[^"']*["'][^>]*>([\s\S]*?)<\/nav>/i.exec(
        html,
      )?.[1] ?? '';
    const navBase = dirname(nav.href);
    const found = topLevelLinks(tocNav).map(({ title, href }) => ({
      title,
      href: joinPath(navBase, href),
    }));
    if (found.length > 0) return found;
  }
  const ncxId = attribute(/<spine\b[^>]*>/i.exec(opf)?.[0] ?? '', 'toc');
  const ncx =
    (ncxId ? manifest.get(ncxId) : undefined) ??
    [...manifest.values()].find((item) => item.type === 'application/x-dtbncx+xml');
  if (!ncx || !entries.has(ncx.href)) return [];
  const xml = utf8(entries.get(ncx.href));
  const ncxBase = dirname(ncx.href);
  return topLevelNavPoints(xml).map(({ title, href }) => ({
    title,
    href: joinPath(ncxBase, href),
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
  entries: EpubEntries,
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
        title: firstHeading(utf8(entries.get(href))) ?? `Sezione ${String(i + 1)}`,
        href,
        documents: [href],
      }))
      .filter((chapter) => xhtmlToText(utf8(entries.get(chapter.href))).length > 0);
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
  entries: EpubEntries,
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
