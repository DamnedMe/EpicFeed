'use client';

import * as z from 'zod';
import { localValue } from '../feed/local-state';

/**
 * Stato della lettura dei libri sul dispositivo (M7, ADR 0022): dove si è
 * arrivati in ogni libro, quali capitoli sono finiti e cosa si è salvato.
 * Come il resto dello studio non passa dal server; i progressi del ripasso
 * dei libri viaggiano nella copia cifrata insieme a quelli delle lezioni.
 */

/** Chiavi in `localStorage` (senza prefisso `ef:`). */
export const READING_KEYS = {
  positions: 'book-positions',
  saved: 'book-saved',
  book: (bookId: string) => `book:${bookId}`,
  chapter: (bookId: string, position: number) => `book-chapter:${bookId}:${String(position)}`,
} as const;

/** Punto di lettura di un libro. */
export const readingPositionSchema = z.object({
  /** Capitolo aperto per ultimo. */
  chapter: z.number().int().min(0),
  /** Elemento del lettore da cui riprendere. */
  key: z.string().max(300),
  /** Capitoli letti fino in fondo. */
  done: z.array(z.number().int().min(0)).max(200),
  updatedAt: z.string().max(40),
});
export type ReadingPosition = z.infer<typeof readingPositionSchema>;

/** Punti di lettura per libro (al massimo 300 libri, come la libreria). */
export const readingPositionsSchema = z.record(z.uuid(), readingPositionSchema);
export type ReadingPositions = z.infer<typeof readingPositionsSchema>;

/** Passaggio o scheda salvati da un libro. */
export const savedBookItemSchema = z.object({
  key: z.string().max(300),
  bookId: z.uuid(),
  chapter: z.number().int().min(0),
  /** Testo da mostrare nell'elenco: la citazione o il titolo della scheda. */
  text: z.string().max(600),
  page: z.number().int().nullable(),
  savedAt: z.string().max(40),
});
export type SavedBookItem = z.infer<typeof savedBookItemSchema>;

export const readingPositions = localValue<ReadingPositions>(
  READING_KEYS.positions,
  readingPositionsSchema,
  {},
);

export const savedBookItems = localValue<SavedBookItem[]>(
  READING_KEYS.saved,
  z.array(savedBookItemSchema).max(2000),
  [],
);

/**
 * Nuovo punto di lettura dopo aver visto un elemento.
 *
 * @param previous - Punto precedente del libro, se c'è.
 * @param chapter - Capitolo.
 * @param key - Elemento.
 * @param finished - `true` se l'elemento è la fine del capitolo.
 * @param now - Data dell'aggiornamento.
 * @returns Il punto aggiornato.
 */
export function advancePosition(
  previous: ReadingPosition | undefined,
  chapter: number,
  key: string,
  finished: boolean,
  now: Date,
): ReadingPosition {
  const done = new Set(previous?.done ?? []);
  if (finished) done.add(chapter);
  return {
    chapter,
    key,
    done: [...done].sort((a, b) => a - b),
    updatedAt: now.toISOString(),
  };
}

/**
 * Quanto del libro si è letto: capitoli finiti sui capitoli inclusi.
 *
 * @param position - Punto di lettura.
 * @param total - Capitoli inclusi.
 * @returns Percentuale intera (0–100).
 */
export function readPercent(position: ReadingPosition | undefined, total: number): number {
  if (!position || total === 0) return 0;
  return Math.min(100, Math.round((position.done.length / total) * 100));
}

/**
 * Il libro letto più di recente, per la scheda *Continua* della libreria.
 *
 * @param positions - Punti di lettura.
 * @param bookIds - Libri ancora in libreria.
 * @returns L'id e il punto, oppure `null`.
 */
export function lastRead(
  positions: ReadingPositions,
  bookIds: ReadonlySet<string>,
): { bookId: string; position: ReadingPosition } | null {
  let best: { bookId: string; position: ReadingPosition } | null = null;
  for (const [bookId, position] of Object.entries(positions)) {
    if (!bookIds.has(bookId)) continue;
    if (!best || position.updatedAt > best.position.updatedAt) best = { bookId, position };
  }
  return best;
}
