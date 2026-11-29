/**
 * Lettura di un libro in PDF sul PC (ADR 0022) con pdf.js: metadati,
 * capitoli dai segnalibri, testo delle pagine e copertina dalla prima pagina.
 * I PDF protetti da password e quelli senza testo (scansioni) vengono fermati
 * con un messaggio chiaro.
 */
import type { PdfBookInfo } from '@epicfeed/library';
import { COVER_MAX_BYTES, inspectPdfDocument, pdfPageText } from '@epicfeed/library';
import type { PdfDocument } from '../feed/slides/pdf.js';
import { withDocument } from '../feed/slides/pdf.js';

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
  return open(data, (doc) => inspectPdfDocument(doc));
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
      parts.push(`[p. ${String(number)}]\n${await pdfPageText(doc, number)}`);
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
      return smallJpeg(canvas);
    } catch {
      return null;
    }
  });
}

/**
 * Ridisegna un'immagine (JPEG, PNG o WebP di un EPUB) come copertina JPEG
 * larga {@link COVER_WIDTH} pixel: stesso formato e peso delle copertine dei
 * PDF, e nessun byte del file originale arriva al server.
 *
 * @param image - Immagine originale.
 * @returns Il JPEG, oppure `null` se l'immagine non si apre.
 */
export async function coverToJpeg(image: Uint8Array): Promise<Buffer | null> {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas');
  try {
    const source = await loadImage(Buffer.from(image));
    const width = Math.min(COVER_WIDTH, source.width);
    const height = Math.round((source.height / source.width) * width);
    if (width < 1 || height < 1 || height > width * 3) return null;
    const canvas = createCanvas(width, height);
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(source, 0, 0, width, height);
    return smallJpeg(canvas);
  } catch {
    return null;
  }
}

/** JPEG sotto i 300 KB accettati dal server, abbassando la qualità se serve. */
function smallJpeg(canvas: {
  toBuffer(type: 'image/jpeg', quality: number): Buffer;
}): Buffer | null {
  for (const quality of [80, 60, 40]) {
    const jpeg = canvas.toBuffer('image/jpeg', quality);
    if (jpeg.length <= COVER_MAX_BYTES) return jpeg;
  }
  return null;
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
