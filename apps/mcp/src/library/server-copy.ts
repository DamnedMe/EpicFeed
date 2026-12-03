/**
 * Copia del file di un libro caricata dall'app sul server (ADR 0027): quando
 * il file non è sul PC (libro aggiunto dal telefono) il server MCP la scarica
 * a parti, controlla che sia proprio il file del libro (dimensione e SHA-256)
 * e la salva in `Documenti\EpicFeed\Libri`, così resta sul PC anche dopo che
 * il server l'ha cancellata a libro pronto.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BookFormat } from '@epicfeed/library';
import { filePartCount } from '@epicfeed/library';

/** Cosa serve per scaricare e riconoscere il file. */
export interface ServerBookFile {
  readonly title: string;
  readonly format: BookFormat;
  readonly fileBytes: number;
  readonly fingerprint: string;
}

/**
 * Scarica tutte le parti del file e le unisce.
 *
 * @param book - Dimensione e impronta attese.
 * @param downloadPart - Scarica una parte dall'API.
 * @returns Il contenuto del file.
 * @throws Error se il contenuto non corrisponde al libro.
 */
export async function downloadBookFile(
  book: Pick<ServerBookFile, 'fileBytes' | 'fingerprint'>,
  downloadPart: (part: number) => Promise<Uint8Array>,
): Promise<Uint8Array> {
  const data = new Uint8Array(book.fileBytes);
  let offset = 0;
  // In ordine, una alla volta: poche richieste leggere, come l'app.
  for (let part = 0; part < filePartCount(book.fileBytes); part += 1) {
    const chunk = await downloadPart(part);
    if (offset + chunk.byteLength > data.byteLength) break;
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const fingerprint = createHash('sha256').update(data).digest('hex');
  if (offset !== book.fileBytes || fingerprint !== book.fingerprint) {
    throw new Error(
      'Il file scaricato da EpicFeed non corrisponde al libro: chiedi allo studente di ricaricarlo dall’app (Libri › il libro › Carica il file).',
    );
  }
  return data;
}

/**
 * Nome di file sicuro su Windows dal titolo del libro.
 *
 * @param title - Titolo.
 * @returns Il nome, senza estensione, di al massimo 80 caratteri.
 */
export function safeFileName(title: string): string {
  // Via i caratteri di controllo e quelli vietati nei nomi di Windows.
  const name = title
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/[<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 80)
    .trim();
  return name === '' ? 'Libro' : name;
}

/**
 * Salva il file nella cartella dei libri senza sovrascrivere un file diverso:
 * se il nome è già preso da un altro contenuto aggiunge « (2) », « (3) »….
 *
 * @param folder - Cartella dei libri (`Documenti\EpicFeed\Libri`).
 * @param book - Titolo e formato del libro.
 * @param data - Contenuto già controllato.
 * @returns Il percorso del file.
 */
export async function saveBookCopy(
  folder: string,
  book: Pick<ServerBookFile, 'title' | 'format'>,
  data: Uint8Array,
): Promise<string> {
  await mkdir(folder, { recursive: true });
  const base = safeFileName(book.title);
  for (let copy = 1; copy < 100; copy += 1) {
    const path = join(folder, `${base}${copy === 1 ? '' : ` (${String(copy)})`}.${book.format}`);
    const existing = await readFile(path).catch(() => null);
    if (existing && Buffer.compare(existing, data) === 0) return path;
    if (!existing) {
      await writeFile(path, data, { flag: 'wx' });
      return path;
    }
  }
  throw new Error('Non riesco a salvare il file del libro in Documenti\\EpicFeed\\Libri.');
}
