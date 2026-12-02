import type { FeedMark, FeedMarks } from '@epicfeed/review';
import * as z from 'zod';
import type { KeyValueStore } from './storage';
import { defaultStore, progressSchema, readValue, STORAGE_KEYS, writeValue } from './storage';

/**
 * Punto del feed da sincronizzare tra telefono e PC (ADR 0024).
 *
 * Posizione e avanzamento restano nelle chiavi di sempre (`position:<materia>`
 * e `progress:<materia>`); qui si tiene solo, per materia, quando ci si è
 * spostati l'ultima volta. Così la copia cifrata dei progressi sa quale
 * dispositivo è più avanti nel tempo e lo fa vincere.
 *
 * Aprire il feed non conta come spostamento: un PC che parte dalla prima
 * scheda non deve cancellare il punto raggiunto sul telefono.
 */

const movesSchema = z.record(z.string().max(64), z.string().max(40));

/**
 * Segna che ci si è spostati nel feed della materia.
 *
 * @param subjectId - Materia.
 * @param now - Momento dello spostamento.
 * @param store - Spazio dei dati (predefinito `localStorage`).
 */
export function markFeedMove(
  subjectId: string,
  now: Date = new Date(),
  store: KeyValueStore | null = defaultStore(),
): void {
  const moves = readValue(STORAGE_KEYS.feedMoves, movesSchema, {}, store);
  writeValue(STORAGE_KEYS.feedMoves, { ...moves, [subjectId]: now.toISOString() }, store);
}

/**
 * Punti del feed del dispositivo, per le materie in cui ci si è spostati.
 *
 * @param store - Spazio dei dati (predefinito `localStorage`).
 * @returns I punti per materia.
 */
export function loadFeedMarks(store: KeyValueStore | null = defaultStore()): FeedMarks {
  const moves = readValue(STORAGE_KEYS.feedMoves, movesSchema, {}, store);
  const marks: Record<string, FeedMark> = {};
  for (const [subjectId, updatedAt] of Object.entries(moves)) {
    const position = readValue(STORAGE_KEYS.position(subjectId), z.string().max(300), null, store);
    if (position === null) continue;
    const progress = readValue(
      STORAGE_KEYS.progress(subjectId),
      progressSchema,
      { furthest: null, lessons: {} },
      store,
    );
    marks[subjectId] = { position, ...progress, updatedAt };
  }
  return marks;
}

/**
 * Applica i punti arrivati dalla sincronizzazione: per ogni materia scrive
 * quelli più recenti dell'ultimo spostamento sul dispositivo.
 *
 * @param marks - Punti uniti (dispositivo e copia sul server).
 * @param store - Spazio dei dati (predefinito `localStorage`).
 * @returns Le materie il cui punto è cambiato.
 */
export function saveFeedMarks(
  marks: FeedMarks,
  store: KeyValueStore | null = defaultStore(),
): string[] {
  const moves = readValue(STORAGE_KEYS.feedMoves, movesSchema, {}, store);
  const changed: string[] = [];
  for (const [subjectId, mark] of Object.entries(marks)) {
    const local = moves[subjectId];
    if (local !== undefined && local >= mark.updatedAt) continue;
    writeValue(STORAGE_KEYS.position(subjectId), mark.position, store);
    writeValue(
      STORAGE_KEYS.progress(subjectId),
      { furthest: mark.furthest, lessons: mark.lessons },
      store,
    );
    moves[subjectId] = mark.updatedAt;
    changed.push(subjectId);
  }
  if (changed.length > 0) writeValue(STORAGE_KEYS.feedMoves, moves, store);
  return changed;
}
