import type {
  AnswerRecord,
  ConceptReviewState,
  DayStreak,
  FeedMarks,
  ProgressSnapshot,
  ProgressStore,
  ReadingMarks,
  SyncableProgressStore,
} from '@epicfeed/review';
import {
  EMPTY_DAY_STREAK,
  MAX_REVIEW_DAYS,
  PROGRESS_SNAPSHOT_VERSION,
  answerRecordSchema,
  mergeSnapshots,
  replayAnswers,
  streakFromDays,
} from '@epicfeed/review';
import * as z from 'zod';
import { readingPositions, readingPositionsSchema } from '../library/reading-state';
import { loadFeedMarks, saveFeedMarks } from '../feed/feed-marks';

/**
 * Progressi del ripasso in IndexedDB (M4, ADR 0017): stati FSRS dei concetti,
 * storico delle risposte, giorni di ripasso e serie. Restano sul dispositivo;
 * una copia cifrata nel browser si sincronizza tra telefono e PC (ADR 0018)
 * attraverso {@link IndexedDbProgressStore.loadSnapshot} e
 * {@link IndexedDbProgressStore.mergeSnapshot}.
 *
 * Ogni valore letto passa da uno schema: un record corrotto o scritto da una
 * versione futura viene ignorato invece di rompere il ripasso.
 */

const DB_NAME = 'epicfeed-progress';
const DB_VERSION = 1;
const REVIEWS = 'reviews';
const ANSWERS = 'answers';
const META = 'meta';
const STREAK_KEY = 'dayStreak';
const DAYS_KEY = 'reviewDays';

const isoDate = z.string().max(40);

const reviewSchema: z.ZodType<ConceptReviewState> = z.object({
  conceptId: z.string().min(1).max(200),
  due: isoDate,
  stability: z.number().min(0),
  difficulty: z.number().min(0),
  scheduledDays: z.number().min(0),
  learningSteps: z.number().int().min(0),
  reps: z.number().int().min(0),
  lapses: z.number().int().min(0),
  wrong: z.number().int().min(0),
  phase: z.enum(['new', 'learning', 'review', 'relearning']),
  lastReview: isoDate.nullable(),
  lastGrade: z.enum(['again', 'hard', 'good']).nullable(),
  lastQuestionId: z.string().max(300).nullable(),
});

const streakSchema: z.ZodType<DayStreak> = z.object({
  lastDay: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  days: z.number().int().min(0),
  best: z.number().int().min(0),
});

/** Risposta dello storico: la stessa forma della copia cifrata. */
export const answerSchema: z.ZodType<AnswerRecord> = answerRecordSchema;

const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const daysSchema = z.array(daySchema).max(MAX_REVIEW_DAYS * 2);

/** Valori validi di un elenco letto da IndexedDB (gli altri si scartano). */
function valid<T>(schema: z.ZodType<T>, rows: readonly unknown[]): T[] {
  return rows.flatMap((row) => {
    const parsed = schema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}

/** Promessa di una richiesta IndexedDB. */
function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error('Richiesta IndexedDB non riuscita'));
    };
  });
}

/** Promessa della fine di una transazione (scritture confermate su disco). */
function committed(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => {
      resolve();
    };
    transaction.onerror = () => {
      reject(transaction.error ?? new Error('Transazione IndexedDB non riuscita'));
    };
    transaction.onabort = () => {
      reject(transaction.error ?? new Error('Transazione IndexedDB annullata'));
    };
  });
}

/**
 * Apre (o crea) il database dei progressi.
 *
 * @param factory - IndexedDB del browser, sostituibile nei test.
 * @returns Il database.
 */
export function openProgressDb(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  const request = factory.open(DB_NAME, DB_VERSION);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(REVIEWS))
      db.createObjectStore(REVIEWS, { keyPath: 'conceptId' });
    if (!db.objectStoreNames.contains(ANSWERS))
      db.createObjectStore(ANSWERS, { autoIncrement: true });
    if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
  };
  return done(request);
}

/** Progressi in IndexedDB. */
/**
 * Punti di lettura dei libri, che stanno in `localStorage` (M7) ma viaggiano
 * nella stessa copia cifrata dei progressi.
 */
export interface ReadingMarksPort {
  load(): ReadingMarks;
  save(marks: ReadingMarks): void;
}

const NO_READING: ReadingMarksPort = { load: () => ({}), save: () => undefined };

/**
 * Punti del feed per materia, che stanno in `localStorage` (ADR 0024) e
 * viaggiano anche loro nella copia cifrata.
 */
export interface FeedMarksPort {
  load(): FeedMarks;
  save(marks: FeedMarks): void;
}

const NO_FEED: FeedMarksPort = { load: () => ({}), save: () => undefined };

export class IndexedDbProgressStore implements ProgressStore, SyncableProgressStore {
  /**
   * @param db - Database aperto con {@link openProgressDb}.
   * @param reading - Punti di lettura dei libri da sincronizzare con i progressi.
   * @param feed - Punti del feed da sincronizzare con i progressi.
   */
  constructor(
    private readonly db: IDBDatabase,
    private readonly reading: ReadingMarksPort = NO_READING,
    private readonly feed: FeedMarksPort = NO_FEED,
  ) {}

  /** @inheritdoc */
  async loadReviews(): Promise<ConceptReviewState[]> {
    const rows = await done(this.db.transaction(REVIEWS).objectStore(REVIEWS).getAll());
    return rows.flatMap((row: unknown) => {
      const parsed = reviewSchema.safeParse(row);
      return parsed.success ? [parsed.data] : [];
    });
  }

  /** @inheritdoc */
  async getReview(conceptId: string): Promise<ConceptReviewState | undefined> {
    const row: unknown = await done(
      this.db.transaction(REVIEWS).objectStore(REVIEWS).get(conceptId),
    );
    const parsed = reviewSchema.safeParse(row);
    return parsed.success ? parsed.data : undefined;
  }

  /** @inheritdoc */
  async saveAnswer(state: ConceptReviewState, answer: AnswerRecord): Promise<void> {
    // Stato e risposta nella stessa transazione: o entrambi o nessuno.
    const transaction = this.db.transaction([REVIEWS, ANSWERS], 'readwrite');
    transaction.objectStore(REVIEWS).put(state);
    transaction.objectStore(ANSWERS).add(answer);
    await committed(transaction);
  }

  /** @inheritdoc */
  async loadDayStreak(): Promise<DayStreak> {
    const row: unknown = await done(this.db.transaction(META).objectStore(META).get(STREAK_KEY));
    const parsed = streakSchema.safeParse(row);
    return parsed.success ? parsed.data : EMPTY_DAY_STREAK;
  }

  /** @inheritdoc */
  async saveDayStreak(streak: DayStreak): Promise<void> {
    const transaction = this.db.transaction(META, 'readwrite');
    const meta = transaction.objectStore(META);
    meta.put(streak, STREAK_KEY);
    // Anche il giorno, per unire le serie di più dispositivi.
    const day = streak.lastDay;
    if (day) {
      const request = meta.get(DAYS_KEY);
      request.onsuccess = () => {
        const parsed = daysSchema.safeParse(request.result);
        const days = parsed.success ? parsed.data : [];
        if (!days.includes(day)) meta.put([...days, day].sort().slice(-MAX_REVIEW_DAYS), DAYS_KEY);
      };
    }
    await committed(transaction);
  }

  /** @inheritdoc */
  async loadSnapshot(): Promise<ProgressSnapshot> {
    const transaction = this.db.transaction([ANSWERS, META]);
    const answers = done(transaction.objectStore(ANSWERS).getAll());
    const days = done(transaction.objectStore(META).get(DAYS_KEY));
    const streak = done(transaction.objectStore(META).get(STREAK_KEY));
    return {
      ...toSnapshot(await answers, await days, await streak),
      reading: this.reading.load(),
      feed: this.feed.load(),
    };
  }

  /** @inheritdoc */
  mergeSnapshot(remote: ProgressSnapshot): Promise<ProgressSnapshot> {
    // Una sola transazione: si rilegge quello che c'è adesso (anche risposte
    // date mentre la copia arrivava dal server), si unisce e si riscrive.
    const transaction = this.db.transaction([REVIEWS, ANSWERS, META], 'readwrite');
    const answersStore = transaction.objectStore(ANSWERS);
    const meta = transaction.objectStore(META);
    let merged: ProgressSnapshot | null = null;
    const answers = answersStore.getAll();
    const days = meta.get(DAYS_KEY);
    const streak = meta.get(STREAK_KEY);
    streak.onsuccess = () => {
      const local = {
        ...toSnapshot(answers.result, days.result, streak.result),
        reading: this.reading.load(),
        feed: this.feed.load(),
      };
      merged = mergeSnapshots(local, remote);
      const reviews = transaction.objectStore(REVIEWS);
      reviews.clear();
      for (const state of replayAnswers(merged.answers)) reviews.put(state);
      answersStore.clear();
      for (const answer of merged.answers) answersStore.add(answer);
      meta.put(merged.reviewDays, DAYS_KEY);
      meta.put(streakFromDays(merged.reviewDays, merged.bestStreak), STREAK_KEY);
    };
    return committed(transaction).then(() => {
      if (!merged) throw new Error('Unione dei progressi non riuscita');
      this.reading.save(merged.reading ?? {});
      this.feed.save(merged.feed ?? {});
      return merged;
    });
  }

  /**
   * Numero di risposte registrate (per i riepiloghi e i test).
   *
   * @returns Il conteggio.
   */
  countAnswers(): Promise<number> {
    return done(this.db.transaction(ANSWERS).objectStore(ANSWERS).count());
  }

  /** Cancella tutti i progressi (uscita dall'account). */
  async clear(): Promise<void> {
    const transaction = this.db.transaction([REVIEWS, ANSWERS, META], 'readwrite');
    for (const name of [REVIEWS, ANSWERS, META]) transaction.objectStore(name).clear();
    await committed(transaction);
  }
}

/** Copia dei progressi dai valori grezzi di IndexedDB. */
function toSnapshot(answers: unknown, days: unknown, streak: unknown): ProgressSnapshot {
  const parsedDays = daysSchema.safeParse(days);
  const parsedStreak = streakSchema.safeParse(streak);
  const reviewDays = parsedDays.success ? parsedDays.data : [];
  // Progressi di prima della sincronizzazione: l'ultimo giorno della serie.
  const lastDay = parsedStreak.success ? parsedStreak.data.lastDay : null;
  const allDays = lastDay && !reviewDays.includes(lastDay) ? [...reviewDays, lastDay] : reviewDays;
  return {
    version: PROGRESS_SNAPSHOT_VERSION,
    answers: valid(answerSchema, Array.isArray(answers) ? answers : []),
    reviewDays: [...allDays].sort().slice(-MAX_REVIEW_DAYS),
    bestStreak: parsedStreak.success ? parsedStreak.data.best : 0,
  };
}

/** Punti di lettura del lettore dei libri (`ef:book-positions`). */
const readingMarksPort: ReadingMarksPort = {
  load: () => readingPositions.get(),
  save: (marks) => {
    readingPositions.set(readingPositionsSchema.catch({}).parse(marks));
  },
};

/** Punti del feed (`ef:position:*`, `ef:progress:*`, `ef:feed-moves`). */
const feedMarksPort: FeedMarksPort = {
  load: () => loadFeedMarks(),
  save: (marks) => {
    saveFeedMarks(marks);
  },
};

let shared: Promise<IndexedDbProgressStore | null> | null = null;
const listeners = new Set<() => void>();

/**
 * Progressi del dispositivo, aperti una volta sola.
 *
 * @returns I progressi, oppure `null` se IndexedDB non c'è o è bloccato
 *   (navigazione privata su alcuni browser): lo studio continua senza ripasso.
 */
export function progressStore(): Promise<IndexedDbProgressStore | null> {
  shared ??= (async () => {
    try {
      if (typeof indexedDB === 'undefined') return null;
      return new IndexedDbProgressStore(await openProgressDb(), readingMarksPort, feedMarksPort);
    } catch {
      return null;
    }
  })();
  return shared;
}

/**
 * Avvisa chi mostra i progressi che sono cambiati.
 */
export function notifyProgress(): void {
  for (const listener of listeners) listener();
}

/**
 * Ascolta i cambi dei progressi in questa pagina.
 *
 * @param listener - Funzione da chiamare a ogni cambio.
 * @returns La funzione per smettere di ascoltare.
 */
export function onProgress(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
