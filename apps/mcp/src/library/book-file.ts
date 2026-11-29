/**
 * Un libro sul PC (ADR 0022): formato, impronta, metadati, capitoli e testo
 * di un capitolo, per PDF ed EPUB. Il file resta sul PC; ciò che esce verso
 * EpicFeed è la scheda del libro, mai il contenuto del file.
 */
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import type { BookFormat, ChapterDraft, EpubBook, PdfBookInfo } from '@epicfeed/library';
import { BOOK_LIMITS, chaptersFromOutline, looksScanned } from '@epicfeed/library';
import { openEpub } from './epub.js';
import { coverToJpeg, inspectPdf, readPdfRange, renderPdfCover } from './pdf-book.js';

/** Testo massimo di un capitolo passato a Claude (circa 30.000 parole). */
export const MAX_CHAPTER_CHARS = 180_000;

/** Dove sta un capitolo nel file: pagine (PDF) o documento (EPUB). */
export interface ChapterLocation {
  readonly pageStart?: number | undefined;
  readonly pageEnd?: number | undefined;
  readonly href?: string | undefined;
}

/** Libro aperto dal PC. */
export interface BookFile {
  readonly path: string;
  readonly format: BookFormat;
  readonly fileBytes: number;
  readonly fingerprint: string;
  readonly title: string;
  readonly author: string | null;
  readonly language: string | null;
  readonly pageCount: number | null;
  /** Capitoli trovati nel file; vuoto per un PDF senza segnalibri. */
  readonly chapters: readonly ChapterDraft[];
  /** Prima riga di ogni pagina di un PDF senza segnalibri, per proporre i capitoli. */
  readonly headings: PdfBookInfo['headings'];
  /** Copertina in JPEG largo al massimo 480 pixel, pronta da inviare, se c’è. */
  cover(): Promise<Buffer | null>;
  /** Testo di un capitolo, tagliato a {@link MAX_CHAPTER_CHARS}. */
  readChapter(chapter: ChapterLocation): Promise<{ text: string; truncated: boolean }>;
  /** Un campione del testo, per indovinare la lingua. */
  sample(): Promise<string>;
}

/**
 * Impronta SHA-256 del contenuto.
 *
 * @param data - Contenuto del file.
 * @returns L'impronta in esadecimale minuscolo.
 */
export function fingerprintOf(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * Formato dal contenuto (non solo dall'estensione): `%PDF` all'inizio, o uno
 * zip con `mimetype` dell'EPUB.
 *
 * @param data - Contenuto del file.
 * @returns Il formato, oppure `null`.
 */
export function detectFormat(data: Uint8Array): BookFormat | null {
  const head = Buffer.from(data.subarray(0, 64)).toString('latin1');
  if (head.startsWith('%PDF')) return 'pdf';
  if (head.startsWith('PK') && head.includes('mimetypeapplication/epub+zip')) return 'epub';
  if (head.startsWith('PK')) return 'epub';
  return null;
}

/**
 * Apre un libro dal PC.
 *
 * @param path - Percorso del file PDF o EPUB.
 * @returns Il libro aperto.
 * @throws Error con un messaggio per lo studente (file mancante, troppo grande, protetto, senza testo…).
 */
export async function openBookFile(path: string): Promise<BookFile> {
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) throw new Error(`Non trovo il file "${path}" sul PC.`);
  if (info.size > BOOK_LIMITS.fileBytes) throw new Error('Il file supera 200 MB.');
  const data = await readFile(path);
  const format = detectFormat(data);
  if (!format) throw new Error(`"${basename(path)}" non è un PDF né un EPUB.`);
  const fallbackTitle = basename(path, extname(path)).replace(/[_-]+/g, ' ').trim() || 'Libro';
  const common = { path, format, fileBytes: info.size, fingerprint: fingerprintOf(data) };
  return format === 'pdf'
    ? openPdfBook(data, common, fallbackTitle)
    : openEpubBook(await openEpub(data), common, fallbackTitle);
}

type Common = Pick<BookFile, 'path' | 'format' | 'fileBytes' | 'fingerprint'>;

/** PDF: capitoli dai segnalibri, testo per intervallo di pagine. */
async function openPdfBook(file: Buffer, common: Common, fallbackTitle: string): Promise<BookFile> {
  // pdf.js rifiuta i Buffer di Node: serve un Uint8Array semplice.
  const data = new Uint8Array(file);
  const pdf = await inspectPdf(data);
  if (looksScanned(pdf)) {
    throw new Error(
      'Questo PDF non contiene testo (sembra una scansione): serve il riconoscimento del testo (OCR), che EpicFeed non fa ancora.',
    );
  }
  return {
    ...common,
    title: pdf.title ?? fallbackTitle,
    author: pdf.author,
    language: pdf.language,
    pageCount: pdf.pageCount,
    chapters: chaptersFromOutline(pdf.outline, pdf.pageCount),
    headings: pdf.outline.length > 0 ? [] : pdf.headings,
    cover: () => renderPdfCover(data),
    readChapter: async ({ pageStart, pageEnd }) =>
      cut(await readPdfRange(data, pageStart ?? 1, pageEnd ?? pageStart ?? 1)),
    sample: () => readPdfRange(data, 1, Math.min(pdf.pageCount, 12)),
  };
}

/** EPUB: capitoli dall'indice, testo dai documenti dello spine. */
function openEpubBook(epub: EpubBook, common: Common, fallbackTitle: string): BookFile {
  const byHref = new Map(epub.chapters.map((chapter) => [chapter.href, chapter]));
  return {
    ...common,
    title: epub.title ?? fallbackTitle,
    author: epub.author,
    language: epub.language && /^[a-z]{2}$/.test(epub.language) ? epub.language : null,
    pageCount: null,
    chapters: epub.chapters.slice(0, BOOK_LIMITS.chapters).map((chapter, position) => ({
      position,
      title: chapter.title,
      href: chapter.href,
      included: true,
    })),
    headings: [],
    cover: () => (epub.cover ? coverToJpeg(epub.cover.data) : Promise.resolve(null)),
    readChapter: ({ href }) => {
      const chapter = href === undefined ? undefined : byHref.get(href);
      if (!chapter)
        return Promise.reject(new Error('Il capitolo non è più nel file: forse è cambiato.'));
      return Promise.resolve(cut(epub.readText(chapter)));
    },
    sample: () =>
      Promise.resolve(
        epub.chapters
          .slice(0, 3)
          .map((chapter) => epub.readText(chapter))
          .join('\n'),
      ),
  };
}

/** Taglia un testo troppo lungo per Claude. */
function cut(text: string): { text: string; truncated: boolean } {
  return text.length > MAX_CHAPTER_CHARS
    ? { text: text.slice(0, MAX_CHAPTER_CHARS), truncated: true }
    : { text, truncated: false };
}
