/**
 * Lettura di un libro in PDF sul PC (ADR 0022) con pdf.js: metadati,
 * capitoli dai segnalibri, testo delle pagine e copertina dalla prima pagina.
 * I PDF protetti da password e quelli senza testo (scansioni) vengono fermati
 * con un messaggio chiaro.
 */
import type { PdfDocument } from '../feed/slides/pdf.js';
import { withDocument } from '../feed/slides/pdf.js';

/** Capitolo trovato nei segnalibri: titolo e pagina d'inizio. */
export interface PdfOutlineEntry {
  readonly title: string;
  readonly page: number;
}

/** PDF aperto. */
export interface PdfBookInfo {
  readonly pageCount: number;
  readonly title: string | null;
  readonly author: string | null;
  readonly language: string | null;
  /** Segnalibri di primo livello, in ordine di pagina; vuoto se mancano. */
  readonly outline: readonly PdfOutlineEntry[];
  /** Prima riga di ogni pagina (fino a 600 pagine): serve a Claude per proporre i capitoli. */
  readonly headings: readonly { readonly page: number; readonly line: string }[];
  /** Caratteri di testo trovati nelle pagine lette. */
  readonly textChars: number;
}

/** Pagine lette per i titoli e il controllo del testo. */
const MAX_HEADING_PAGES = 600;

/** Sotto questa media di caratteri per pagina il PDF è considerato una scansione. */
export const MIN_CHARS_PER_PAGE = 80;

/** Larghezza della copertina, in pixel. */
export const COVER_WIDTH = 480;

/**
 * Apre il PDF e ne legge metadati, segnalibri e prima riga delle pagine.
 *
 * @param data - Contenuto del file.
 * @returns Le informazioni del libro.
 * @throws Error con un messaggio per lo studente se il PDF è protetto o non si apre.
 */
export async function inspectPdf(data: Uint8Array): Promise<PdfBookInfo> {
  return open(data, async (doc) => {
    const meta = await doc.getMetadata().catch(() => null);
    const infoTitle = metaString(meta?.info, 'Title');
    const infoAuthor = metaString(meta?.info, 'Author');
    const language = metaString(meta?.info, 'Language')?.slice(0, 2).toLowerCase() ?? null;
    const outline = await readOutline(doc);
    const headings: { page: number; line: string }[] = [];
    let textChars = 0;
    const last = Math.min(doc.numPages, MAX_HEADING_PAGES);
    for (let number = 1; number <= last; number += 1) {
      const pageText = await pageToText(doc, number);
      textChars += pageText.length;
      const line =
        pageText
          .split('\n')
          .find((row) => row.trim().length > 2)
          ?.trim() ?? '';
      headings.push({ page: number, line: line.slice(0, 120) });
    }
    return {
      pageCount: doc.numPages,
      title: infoTitle,
      author: infoAuthor,
      language: language && /^[a-z]{2}$/.test(language) ? language : null,
      outline,
      headings,
      textChars: Math.round((textChars / last) * doc.numPages),
    };
  });
}

/**
 * Testo di un intervallo di pagine, con il numero di pagina prima di ognuna
 * (`[p. 41]`), così Claude indica le pagine dei passaggi.
 *
 * @param data - Contenuto del file.
 * @param from - Prima pagina (da 1).
 * @param to - Ultima pagina.
 * @returns Il testo.
 */
export async function readPdfRange(data: Uint8Array, from: number, to: number): Promise<string> {
  return open(data, async (doc) => {
    const parts: string[] = [];
    for (let number = Math.max(1, from); number <= Math.min(to, doc.numPages); number += 1) {
      parts.push(`[p. ${String(number)}]\n${await pageToText(doc, number)}`);
    }
    return parts.join('\n\n');
  });
}

/**
 * Disegna la prima pagina come copertina JPEG, larga {@link COVER_WIDTH} pixel.
 *
 * @param data - Contenuto del file.
 * @returns L'immagine, oppure `null` se la pagina non si disegna.
 */
export async function renderPdfCover(data: Uint8Array): Promise<Buffer | null> {
  const { createCanvas } = await import('@napi-rs/canvas');
  return open(data, async (doc) => {
    try {
      const page = await doc.getPage(1);
      const viewport = page.getViewport({
        scale: COVER_WIDTH / page.getViewport({ scale: 1 }).width,
      });
      const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
      const context = canvas.getContext('2d');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      page.cleanup();
      return canvas.toBuffer('image/jpeg', 80);
    } catch {
      return null;
    }
  });
}

/** Apre il documento traducendo gli errori di pdf.js in messaggi per lo studente. */
async function open<T>(data: Uint8Array, work: (doc: PdfDocument) => Promise<T>): Promise<T> {
  try {
    return await withDocument(data, work);
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new Error(
        'Questo PDF è protetto da password: EpicFeed legge solo libri senza protezione.',
        { cause: error },
      );
    }
    if (
      error instanceof Error &&
      /Invalid PDF|InvalidPDFException/i.test(`${error.name} ${error.message}`)
    ) {
      throw new Error('Il file non è un PDF valido.', { cause: error });
    }
    throw error;
  }
}

/** Testo di una pagina, con gli a capo del PDF. */
async function pageToText(doc: PdfDocument, number: number): Promise<string> {
  const page = await doc.getPage(number);
  const content = await page.getTextContent();
  page.cleanup();
  return content.items
    .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
    .join('')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

/** Segnalibri di primo livello con la loro pagina, in ordine e senza doppioni. */
async function readOutline(doc: PdfDocument): Promise<PdfOutlineEntry[]> {
  const outline = await doc.getOutline().catch(() => null);
  const entries: PdfOutlineEntry[] = [];
  for (const item of outline ?? []) {
    try {
      const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
      const ref = Array.isArray(dest) ? (dest[0] as unknown) : null;
      if (!ref) continue;
      const index =
        typeof ref === 'number'
          ? ref
          : await doc.getPageIndex(ref as Parameters<PdfDocument['getPageIndex']>[0]);
      const title = item.title.replace(/\s+/g, ' ').trim();
      if (title) entries.push({ title: title.slice(0, 300), page: index + 1 });
    } catch {
      // Un segnalibro rotto non ferma gli altri.
    }
  }
  entries.sort((a, b) => a.page - b.page);
  return entries.filter((entry, i) => i === 0 || entry.page !== entries[i - 1]?.page);
}

/** Valore testuale di un campo dei metadati del PDF. */
function metaString(info: unknown, key: string): string | null {
  const value = (info as Record<string, unknown> | undefined)?.[key];
  return typeof value === 'string' && value.trim() !== ''
    ? value.replace(/\s+/g, ' ').trim().slice(0, 200)
    : null;
}
