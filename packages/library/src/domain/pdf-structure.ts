/**
 * Struttura di un libro in PDF (ADR 0022): metadati, capitoli dai segnalibri,
 * testo delle pagine. Lavora su un documento già aperto con pdf.js, descritto
 * da {@link PdfDocumentLike}, così la usano sia il server MCP sul PC sia il
 * browser (foglio *Nuovo libro*) senza dipendere da pdf.js.
 */

/** Riferimento a una pagina in un segnalibro (come `RefProxy` di pdf.js). */
export interface PdfPageRef {
  readonly num: number;
  readonly gen: number;
}

/** La parte di un documento pdf.js che serve qui. */
export interface PdfDocumentLike {
  readonly numPages: number;
  getMetadata(): Promise<{ info?: unknown }>;
  getOutline(): Promise<readonly { title: string; dest: unknown }[] | null>;
  getDestination(id: string): Promise<unknown[] | null>;
  getPageIndex(ref: PdfPageRef): Promise<number>;
  getPage(number: number): Promise<{
    getTextContent(): Promise<{ items: readonly object[] }>;
    cleanup(): unknown;
  }>;
}

/** Capitolo trovato nei segnalibri: titolo e pagina d'inizio. */
export interface PdfOutlineEntry {
  readonly title: string;
  readonly page: number;
}

/** Libro in PDF letto. */
export interface PdfBookInfo {
  readonly pageCount: number;
  readonly title: string | null;
  readonly author: string | null;
  readonly language: string | null;
  /** Segnalibri di primo livello, in ordine di pagina; vuoto se mancano. */
  readonly outline: readonly PdfOutlineEntry[];
  /** Prima riga delle pagine lette: serve a Claude per proporre i capitoli. */
  readonly headings: readonly { readonly page: number; readonly line: string }[];
  /** Caratteri di testo stimati in tutto il libro, dalle pagine lette. */
  readonly textChars: number;
}

/** Sotto questa media di caratteri per pagina il PDF è considerato una scansione. */
export const MIN_CHARS_PER_PAGE = 80;

/**
 * Legge metadati, segnalibri e prima riga delle pagine.
 *
 * @param doc - Documento aperto.
 * @param pagesToRead - Pagine lette per i titoli e la stima del testo (dall'inizio).
 * @returns Le informazioni del libro.
 */
export async function inspectPdfDocument(
  doc: PdfDocumentLike,
  pagesToRead = 600,
): Promise<PdfBookInfo> {
  const meta = await doc.getMetadata().catch(() => null);
  const language = metaString(meta?.info, 'Language')?.slice(0, 2).toLowerCase() ?? null;
  const outline = await readOutline(doc);
  const headings: { page: number; line: string }[] = [];
  let textChars = 0;
  const last = Math.max(1, Math.min(doc.numPages, pagesToRead));
  for (let number = 1; number <= last; number += 1) {
    const pageText = await pdfPageText(doc, number);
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
    title: metaString(meta?.info, 'Title'),
    author: metaString(meta?.info, 'Author'),
    language: language && /^[a-z]{2}$/.test(language) ? language : null,
    outline,
    headings,
    textChars: Math.round((textChars / last) * doc.numPages),
  };
}

/**
 * `true` se il PDF ha troppo poco testo per pagina: è una scansione e
 * servirebbe il riconoscimento del testo (OCR).
 *
 * @param info - Libro letto.
 * @returns Se il PDF sembra una scansione.
 */
export function looksScanned(info: Pick<PdfBookInfo, 'textChars' | 'pageCount'>): boolean {
  return info.textChars / info.pageCount < MIN_CHARS_PER_PAGE;
}

/**
 * Testo di una pagina, con gli a capo del PDF.
 *
 * @param doc - Documento aperto.
 * @param number - Pagina (da 1).
 * @returns Il testo.
 */
export async function pdfPageText(doc: PdfDocumentLike, number: number): Promise<string> {
  const page = await doc.getPage(number);
  const content = await page.getTextContent();
  page.cleanup();
  return content.items
    .map((item) =>
      'str' in item && typeof item.str === 'string'
        ? item.str + ('hasEOL' in item && item.hasEOL === true ? '\n' : ' ')
        : '',
    )
    .join('')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

/** Segnalibri di primo livello con la loro pagina, in ordine e senza doppioni. */
async function readOutline(doc: PdfDocumentLike): Promise<PdfOutlineEntry[]> {
  const outline = await doc.getOutline().catch(() => null);
  const entries: PdfOutlineEntry[] = [];
  for (const item of outline ?? []) {
    try {
      const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
      const ref = Array.isArray(dest) ? (dest[0] as unknown) : null;
      if (ref === null || ref === undefined) continue;
      const index = typeof ref === 'number' ? ref : await doc.getPageIndex(ref as PdfPageRef);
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
