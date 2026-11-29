/**
 * Apertura di un EPUB sul PC (ADR 0022): lo zip si legge in memoria con
 * `yauzl` e con tetti di dimensione, la struttura la interpreta
 * {@link parseEpub} di `@epicfeed/library`. Il file non esce dal PC.
 */
import type { EpubBook } from '@epicfeed/library';
import { EPUB_LIMITS, parseEpub } from '@epicfeed/library';
import yauzl from 'yauzl';

/**
 * Apre un EPUB già letto in memoria.
 *
 * @param data - Contenuto del file.
 * @returns Metadati, capitoli e lettore del testo.
 * @throws Error con un messaggio per lo studente se il file non è un EPUB valido o ha il DRM.
 */
export async function openEpub(data: Buffer): Promise<EpubBook> {
  return parseEpub(await readEntries(data));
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
        if (entry.uncompressedSize > EPUB_LIMITS.entryBytes || total > EPUB_LIMITS.totalBytes) {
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
