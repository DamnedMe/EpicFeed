/**
 * Copia temporanea del file di un libro sul server (ADR 0027). Il file viaggia
 * in parti da 4 MB, perché ogni richiesta alle funzioni Vercel deve restare
 * sotto 4,5 MB, e la copia sul server non supera 50 MB. Le regole sono pure:
 * app, API e server MCP calcolano le stesse parti dalla sola dimensione.
 */
import { DomainError } from '@epicfeed/shared';

/** Limiti della copia sul server. */
export const SERVER_FILE_LIMITS = {
  /** Byte di ogni parte (l'ultima può essere più corta). */
  partBytes: 4 * 1024 * 1024,
  /** Dimensione massima di un file copiato sul server (50 MB). */
  fileBytes: 50 * 1024 * 1024,
} as const;

/**
 * Dice se un file può passare dal server: oltre 50 MB lo si aggiunge dal PC.
 *
 * @param fileBytes - Dimensione del file.
 * @returns `true` se il file rientra nel limite.
 */
export function fitsOnServer(fileBytes: number): boolean {
  return fileBytes > 0 && fileBytes <= SERVER_FILE_LIMITS.fileBytes;
}

/**
 * Numero di parti in cui si divide un file.
 *
 * @param fileBytes - Dimensione del file.
 * @returns Le parti (almeno una).
 */
export function filePartCount(fileBytes: number): number {
  return Math.max(1, Math.ceil(fileBytes / SERVER_FILE_LIMITS.partBytes));
}

/**
 * Byte attesi di una parte: tutte piene tranne l'ultima.
 *
 * @param fileBytes - Dimensione del file.
 * @param part - Indice della parte (da 0).
 * @returns La dimensione della parte.
 */
export function filePartBytes(fileBytes: number, part: number): number {
  const start = part * SERVER_FILE_LIMITS.partBytes;
  return Math.min(SERVER_FILE_LIMITS.partBytes, fileBytes - start);
}

/**
 * Controlla una parte prima di salvarla: il file deve rientrare nel limite,
 * l'indice esistere e la dimensione essere esattamente quella attesa, così
 * una parte troncata non arriva mai a Claude Desktop.
 *
 * @param fileBytes - Dimensione del file dichiarata alla creazione del libro.
 * @param part - Indice della parte.
 * @param size - Byte ricevuti.
 * @throws {@link DomainError} `LIMIT_REACHED`, `INVALID_POSITION` o `INVALID_CONTENT`.
 */
export function checkFilePart(fileBytes: number, part: number, size: number): void {
  if (!fitsOnServer(fileBytes)) {
    throw new DomainError(
      'LIMIT_REACHED',
      'Il file supera 50 MB: aggiungilo dal PC con Claude Desktop',
    );
  }
  if (!Number.isInteger(part) || part < 0 || part >= filePartCount(fileBytes)) {
    throw new DomainError('INVALID_POSITION', 'Parte del file non valida');
  }
  if (size !== filePartBytes(fileBytes, part)) {
    throw new DomainError('INVALID_CONTENT', 'La parte del file non ha la dimensione attesa');
  }
}
