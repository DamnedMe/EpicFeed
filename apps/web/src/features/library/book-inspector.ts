import type { BookFormat, ChapterDraft, EpubEntries } from '@epicfeed/library';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  BOOK_LIMITS,
  COVER_MAX_BYTES,
  EPUB_LIMITS,
  chaptersFromOutline,
  guessLanguage,
  inspectPdfDocument,
  looksScanned,
  parseEpub,
  pdfPageText,
} from '@epicfeed/library';

/**
 * Lettura di un libro nel browser per il foglio *Nuovo libro* (ADR 0022,
 * scelta 1): formato, impronta, titolo, capitoli, lingua e copertina. Il file
 * non lascia il dispositivo: al server arrivano solo questi dati e la
 * copertina ridisegnata. Le regole (EPUB, segnalibri del PDF, lingua) sono
 * quelle di `@epicfeed/library`, le stesse del server MCP sul PC.
 */

/** Versione di pdf.js il cui worker è copiato in `public/pdfjs/<versione>/` dal build. */
export const PDFJS_VERSION = '6.5.438';
/** Worker di pdf.js servito dal nostro dominio. */
export const PDFJS_WORKER = `/pdfjs/${PDFJS_VERSION}/pdf.worker.min.mjs`;

/** Larghezza della copertina ridisegnata, in pixel (come sul PC). */
export const COVER_WIDTH = 480;

/** Pagine lette per stimare il testo e la lingua (la prima volta il PDF può essere lungo). */
const PAGES_TO_READ = 12;

/** Libro letto dal file, pronto per la richiesta di creazione. */
export interface InspectedBook {
  readonly fileName: string;
  readonly format: BookFormat;
  readonly fileBytes: number;
  readonly fingerprint: string;
  readonly title: string;
  readonly author: string | null;
  readonly language: string;
  readonly pageCount: number | null;
  /** Capitoli trovati; vuoto per un PDF senza segnalibri. */
  readonly chapters: readonly ChapterDraft[];
  /** Copertina in JPEG, oppure `null` (l'app disegna quella tipografica). */
  readonly cover: Blob | null;
}

/** Ridisegna un'immagine come copertina JPEG (sostituibile nei test). */
export type CoverDrawer = (image: Blob) => Promise<Blob | null>;

/**
 * Legge un file PDF o EPUB scelto dallo studente.
 *
 * @param file - File dal selettore.
 * @returns Il libro letto.
 * @throws Error con un messaggio per lo studente (formato, dimensione, DRM, password, scansione…).
 */
export async function inspectBook(file: File): Promise<InspectedBook> {
  if (file.size > BOOK_LIMITS.fileBytes) throw new Error('Il file supera 200 MB.');
  const data = new Uint8Array(await file.arrayBuffer());
  const format = detectFormat(data);
  if (!format) throw new Error('Il file non è un PDF né un EPUB.');
  const common = {
    fileName: file.name,
    format,
    fileBytes: file.size,
    fingerprint: await sha256(data),
    fallbackTitle: titleFromName(file.name),
  };
  return format === 'pdf' ? inspectPdf(data, common) : inspectEpub(data, common);
}

type Common = Pick<InspectedBook, 'fileName' | 'format' | 'fileBytes' | 'fingerprint'> & {
  readonly fallbackTitle: string;
};

/**
 * Formato dal contenuto: `%PDF` all'inizio, oppure uno zip (EPUB).
 *
 * @param data - Contenuto del file.
 * @returns Il formato, oppure `null`.
 */
export function detectFormat(data: Uint8Array): BookFormat | null {
  if (data[0] === 0x25 && data[1] === 0x50 && data[2] === 0x44 && data[3] === 0x46) return 'pdf';
  if (data[0] === 0x50 && data[1] === 0x4b) return 'epub';
  return null;
}

/**
 * Titolo di ripiego dal nome del file (`algoritmi_in-pratica.pdf` → `algoritmi in pratica`).
 *
 * @param name - Nome del file.
 * @returns Il titolo.
 */
export function titleFromName(name: string): string {
  return (
    name
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, BOOK_LIMITS.title) || 'Libro'
  );
}

/**
 * Impronta SHA-256 del contenuto, come la calcola il server MCP sul PC.
 *
 * @param data - Contenuto del file.
 * @returns L'impronta in esadecimale minuscolo.
 */
export async function sha256(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data.slice().buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * EPUB: lo zip si apre in memoria con tetti di dimensione, la struttura la
 * legge {@link parseEpub}.
 *
 * @param data - Contenuto del file.
 * @param common - Dati comuni del file.
 * @param drawCover - Ridisegno della copertina.
 * @returns Il libro letto.
 */
export async function inspectEpub(
  data: Uint8Array,
  common: Common,
  drawCover: CoverDrawer = drawCoverJpeg,
): Promise<InspectedBook> {
  const epub = parseEpub(await unzipEpub(data));
  const sample = epub.chapters
    .slice(0, 3)
    .map((chapter) => epub.readText(chapter))
    .join('\n');
  const cover = epub.cover
    ? await drawCover(new Blob([epub.cover.data.slice()])).catch(() => null)
    : null;
  return {
    fileName: common.fileName,
    format: common.format,
    fileBytes: common.fileBytes,
    fingerprint: common.fingerprint,
    title: epub.title?.slice(0, BOOK_LIMITS.title) ?? common.fallbackTitle,
    author: epub.author?.slice(0, BOOK_LIMITS.author) ?? null,
    language:
      epub.language && /^[a-z]{2}$/.test(epub.language) ? epub.language : guessLanguage(sample),
    pageCount: null,
    chapters: epub.chapters.slice(0, BOOK_LIMITS.chapters).map((chapter, position) => ({
      position,
      title: chapter.title,
      href: chapter.href,
      included: true,
    })),
    cover,
  };
}

/**
 * Decomprime un EPUB fermandosi su voci o totali troppo grandi (zip "bomba").
 *
 * @param data - Contenuto del file.
 * @returns Le voci per percorso.
 * @throws Error se lo zip non si apre o è troppo grande una volta aperto.
 */
export async function unzipEpub(data: Uint8Array): Promise<EpubEntries> {
  const { unzipSync } = await import('fflate');
  let total = 0;
  const guard = { tooBig: false };
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, {
      filter: (entry) => {
        if (entry.name.endsWith('/')) return false;
        total += entry.originalSize;
        if (entry.originalSize > EPUB_LIMITS.entryBytes || total > EPUB_LIMITS.totalBytes) {
          guard.tooBig = true;
          return false;
        }
        return true;
      },
    });
  } catch {
    throw new Error('Il file non è un EPUB valido.');
  }
  if (guard.tooBig) throw new Error("L'EPUB è troppo grande una volta aperto.");
  return new Map(Object.entries(files));
}

/** PDF: metadati e segnalibri con pdf.js nel browser, copertina dalla prima pagina. */
async function inspectPdf(data: Uint8Array, common: Common): Promise<InspectedBook> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  const task = pdfjs.getDocument({ data: data.slice() });
  let doc: PDFDocumentProxy;
  try {
    doc = await task.promise;
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new Error(
        'Questo PDF è protetto da password: EpicFeed legge solo libri senza protezione.',
        { cause: error },
      );
    }
    throw new Error('Il file non è un PDF valido.', { cause: error });
  }
  try {
    const info = await inspectPdfDocument(doc, PAGES_TO_READ);
    if (looksScanned(info)) {
      throw new Error(
        'Questo PDF non contiene testo (sembra una scansione): serve il riconoscimento del testo (OCR), che EpicFeed non fa ancora.',
      );
    }
    const sample: string[] = [];
    for (let page = 1; page <= Math.min(info.pageCount, PAGES_TO_READ); page += 1) {
      sample.push(await pdfPageText(doc, page));
    }
    return {
      fileName: common.fileName,
      format: common.format,
      fileBytes: common.fileBytes,
      fingerprint: common.fingerprint,
      title: info.title ?? common.fallbackTitle,
      author: info.author,
      language: info.language ?? guessLanguage(sample.join('\n')),
      pageCount: info.pageCount,
      chapters: chaptersFromOutline(info.outline, info.pageCount),
      cover: await renderFirstPage(doc).catch(() => null),
    };
  } finally {
    await task.destroy();
  }
}

/** Disegna la prima pagina del PDF come copertina JPEG. */
async function renderFirstPage(doc: PDFDocumentProxy): Promise<Blob | null> {
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale: COVER_WIDTH / page.getViewport({ scale: 1 }).width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: context, viewport }).promise;
  page.cleanup();
  return smallJpeg(canvas);
}

/**
 * Ridisegna un'immagine (copertina dell'EPUB o scelta con *cambia*) come JPEG
 * largo al massimo {@link COVER_WIDTH} pixel e sotto i 300 KB.
 *
 * @param image - Immagine originale.
 * @returns Il JPEG, oppure `null` se l'immagine non si apre o è troppo stretta.
 */
export async function drawCoverJpeg(image: Blob): Promise<Blob | null> {
  const bitmap = await createImageBitmap(image);
  const width = Math.min(COVER_WIDTH, bitmap.width);
  const height = Math.round((bitmap.height / bitmap.width) * width);
  if (width < 1 || height < 1 || height > width * 3) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return smallJpeg(canvas);
}

/** JPEG sotto i 300 KB accettati dal server, abbassando la qualità se serve. */
async function smallJpeg(canvas: HTMLCanvasElement): Promise<Blob | null> {
  for (const quality of [0.8, 0.6, 0.4]) {
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', quality);
    });
    if (blob && blob.size <= COVER_MAX_BYTES) return blob;
  }
  return null;
}
