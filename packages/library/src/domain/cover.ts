/**
 * Copertina tipografica (ADR 0005): quando l'EPUB non ha copertina e il PDF
 * non ha una prima pagina utilizzabile, l'app disegna il titolo su un fondo
 * scelto dal titolo stesso, così lo stesso libro ha sempre lo stesso colore.
 * Le copertine vere sono JPEG controllati da {@link checkCoverImage}.
 */
import { DomainError } from '@epicfeed/shared';

/** Fondo e testo di una copertina tipografica (dal mockup della libreria). */
export interface TypographicCover {
  readonly background: string;
  readonly foreground: string;
}

/** Tavolozza delle copertine: blu notte, carta, grafite, rosso mattone, verde bosco. */
export const COVER_PALETTE: readonly TypographicCover[] = [
  { background: '#1E3A5F', foreground: '#F2EEE4' },
  { background: '#ECE6D8', foreground: '#1C1C1F' },
  { background: '#2A2A30', foreground: '#E6E9EE' },
  { background: '#6B1F1A', foreground: '#F4E9E3' },
  { background: '#1F4436', foreground: '#E8F0EA' },
];

/**
 * Sceglie la copertina tipografica di un titolo con un hash FNV-1a: stabile
 * su ogni dispositivo e senza nulla da salvare.
 *
 * @param title - Titolo del libro.
 * @returns Fondo e colore del testo.
 */
export function typographicCover(title: string): TypographicCover {
  let hash = 0x811c9dc5;
  for (const char of title.normalize('NFC').toLowerCase()) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return COVER_PALETTE[hash % COVER_PALETTE.length] as TypographicCover;
}

/** Dimensione massima di una copertina salvata (JPEG largo 480 pixel). */
export const COVER_MAX_BYTES = 300 * 1024;

/**
 * Controlla una copertina prima di salvarla: deve essere un JPEG (l'app e il
 * server MCP la ridisegnano sempre in JPEG) e non superare
 * {@link COVER_MAX_BYTES}.
 *
 * @param data - Byte dell'immagine.
 * @throws {@link DomainError} `INVALID_CONTENT` o `LIMIT_REACHED`.
 */
export function checkCoverImage(data: Uint8Array): void {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) {
    throw new DomainError('INVALID_CONTENT', 'La copertina deve essere un’immagine JPEG');
  }
  if (data.length > COVER_MAX_BYTES) {
    throw new DomainError('LIMIT_REACHED', 'La copertina supera 300 KB');
  }
}
