import * as z from 'zod';

/**
 * Contratto dell'API dei progressi sincronizzati (M4, ADR 0018): la web app
 * manda e riceve una copia **già cifrata** nel browser. Il server controlla
 * solo forma e dimensioni; il contenuto non lo può leggere.
 */

/** Come si ricava la chiave dalla password (vedi ADR 0018). */
export const PROGRESS_KDF = 'pbkdf2-sha256-600000';

/** Massimo del testo cifrato, in caratteri base64 (~3 MB di dati). */
export const MAX_PROGRESS_CIPHERTEXT = 4_000_000;

const base64 = (length: z.ZodString) => length.regex(/^[A-Za-z0-9+/]+={0,2}$/);

/** Parte cifrata della copia, uguale in lettura e scrittura. */
export const encryptedProgressSchema = z.strictObject({
  kdf: z.string().regex(/^[a-z0-9-]{1,40}$/),
  /** 16 byte casuali, nuovi a ogni scrittura (HKDF). */
  salt: base64(z.string().length(24)),
  /** 12 byte casuali di AES-GCM, nuovi a ogni scrittura. */
  iv: base64(z.string().length(16)),
  ciphertext: base64(z.string().min(24).max(MAX_PROGRESS_CIPHERTEXT)),
});
/** Parte cifrata della copia. */
export type EncryptedProgress = z.infer<typeof encryptedProgressSchema>;

/** `GET /api/progress`: la copia sul server (404 se non c'è). */
export const progressResponseSchema = encryptedProgressSchema.extend({
  revision: z.number().int().min(1),
});
/** Corpo di `GET /api/progress`. */
export type ProgressResponse = z.infer<typeof progressResponseSchema>;

/**
 * `PUT /api/progress`: scrive la copia solo se sul server c'è ancora
 * `baseRevision` (`null` = nessuna copia), altrimenti `409`.
 */
export const progressPutSchema = encryptedProgressSchema.extend({
  baseRevision: z.number().int().min(1).nullable(),
});
/** Corpo di `PUT /api/progress`. */
export type ProgressPut = z.infer<typeof progressPutSchema>;

/** Risposta di `PUT /api/progress`. */
export const progressPutResponseSchema = z.strictObject({
  revision: z.number().int().min(1),
});
/** Risposta di `PUT /api/progress`. */
export type ProgressPutResponse = z.infer<typeof progressPutResponseSchema>;

/**
 * Risposta dello storico come viaggia dentro la copia cifrata. Le sorgenti
 * sono quelle di `AnswerSource`: aggiungerne una vuol dire cambiare la
 * versione della copia, perché un'app più vecchia scarterebbe la copia intera.
 */
export const answerRecordSchema = z.object({
  conceptId: z.string().min(1).max(200),
  questionId: z.string().max(300).nullable(),
  source: z.enum(['feed', 'review', 'quiz', 'exercise', 'interview']),
  grade: z.enum(['again', 'hard', 'good']),
  language: z.enum(['it', 'en']),
  at: z.iso.datetime(),
});

/** Progressi in chiaro, come stanno dentro la copia cifrata (ADR 0018). */
export const progressSnapshotSchema = z.object({
  version: z.literal(1),
  answers: z.array(answerRecordSchema),
  reviewDays: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  bestStreak: z.number().int().min(0),
  /** Punti di lettura dei libri (M7); assente nelle copie di prima. */
  reading: z
    .record(
      z.string().max(64),
      z.object({
        chapter: z.number().int().min(0).max(199),
        key: z.string().max(300),
        done: z.array(z.number().int().min(0).max(199)).max(200),
        updatedAt: z.iso.datetime(),
      }),
    )
    .refine((marks) => Object.keys(marks).length <= 300, 'Troppi libri')
    .optional(),
  /** Punti del feed per materia; assente nelle copie di prima. */
  feed: z
    .record(
      z.string().max(64),
      z.object({
        position: z.string().max(300),
        furthest: z.string().max(300).nullable(),
        lessons: z
          .record(z.string().max(64), z.string().max(300))
          .refine((lessons) => Object.keys(lessons).length <= 500, 'Troppe lezioni'),
        updatedAt: z.iso.datetime(),
      }),
    )
    .refine((marks) => Object.keys(marks).length <= 100, 'Troppe materie')
    .optional(),
});
