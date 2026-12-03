/**
 * Contratti dei libri (ADR 0022): richieste della web app e del server MCP,
 * feed di un capitolo come lo produce Claude e come lo legge il lettore.
 * Gli schemi controllano la forma; le regole tra elementi sono in
 * `normalizeBook` e `checkChapterFeed` del dominio.
 */
import {
  FEED_LIMITS,
  bilingual,
  conceptSchema,
  feedCardSchema,
  line,
  paragraph,
  promptVersionSchema,
  quizItemSchema,
  slug,
} from '@epicfeed/feed';
import * as z from 'zod';
import { BOOK_LIMITS } from '../domain/book.js';
import type { ChapterFeedDraft } from '../domain/chapter-feed.js';
import { CHAPTER_FEED_LIMITS } from '../domain/chapter-feed.js';

const page = z.number().int().min(1).max(BOOK_LIMITS.pages);

/** Capitolo letto dal file. */
export const chapterDraftSchema = z.strictObject({
  position: z
    .number()
    .int()
    .min(0)
    .max(BOOK_LIMITS.chapters - 1),
  title: z.string().min(1).max(BOOK_LIMITS.chapterTitle),
  pageStart: page.optional(),
  pageEnd: page.optional(),
  href: z.string().min(1).max(500).optional(),
  included: z.boolean(),
});

/** Lingua del testo del libro (ISO 639-1). */
export const bookLanguageSchema = z.string().regex(/^[a-z]{2}$/, 'Lingua non valida');

/** Corpo di `POST /api/books` (app) e `POST /api/generation/books` (Claude Desktop). */
export const createBookRequestSchema = z.strictObject({
  title: z.string().min(1).max(BOOK_LIMITS.title),
  author: z.string().max(BOOK_LIMITS.author).optional(),
  format: z.enum(['pdf', 'epub']),
  mode: z.enum(['study', 'read']),
  clipLength: z.enum(['short', 'medium', 'long']),
  language: bookLanguageSchema,
  pageCount: z.number().int().min(1).max(BOOK_LIMITS.pages).optional(),
  fileBytes: z.number().int().min(1).max(BOOK_LIMITS.fileBytes),
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/, 'Impronta non valida'),
  chapters: z.array(chapterDraftSchema).min(1).max(BOOK_LIMITS.chapters),
});

/** Libro da creare, dopo la validazione della forma. */
export type CreateBookRequest = z.infer<typeof createBookRequestSchema>;

/** Corpo di `PATCH /api/books/{id}`: cambia modalità, lunghezza, titolo o capitoli inclusi. */
export const updateBookRequestSchema = z
  .strictObject({
    title: z.string().min(1).max(BOOK_LIMITS.title).optional(),
    mode: z.enum(['study', 'read']).optional(),
    clipLength: z.enum(['short', 'medium', 'long']).optional(),
    /** Posizioni dei capitoli da includere: le altre si escludono. */
    includedPositions: z.array(z.number().int().min(0)).max(BOOK_LIMITS.chapters).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Nessuna modifica');

/** Modifiche a un libro. */
export type UpdateBookRequest = z.infer<typeof updateBookRequestSchema>;

/** Scheda di studio di un libro. */
export const bookCardSchema = feedCardSchema.omit({ sourcePartId: true, origin: true }).extend({
  page: page.optional(),
});

/** Passaggio chiave. */
export const bookPassageSchema = z.strictObject({
  id: slug,
  quote: paragraph(CHAPTER_FEED_LIMITS.quote),
  translation: bilingual(paragraph(CHAPTER_FEED_LIMITS.quote)),
  idea: bilingual(paragraph(CHAPTER_FEED_LIMITS.idea)),
  page: page.optional(),
  context: paragraph(CHAPTER_FEED_LIMITS.context),
});

/** Feed di un capitolo come lo produce Claude. */
export const chapterFeedDraftSchema = z.strictObject({
  idea: bilingual(paragraph(CHAPTER_FEED_LIMITS.idea)),
  passages: z.array(bookPassageSchema).max(CHAPTER_FEED_LIMITS.passages.max),
  cards: z.array(bookCardSchema).max(FEED_LIMITS.cards.max),
  quiz: z.array(quizItemSchema).max(FEED_LIMITS.quiz.max),
  concepts: z.array(conceptSchema).max(FEED_LIMITS.concepts.max),
});

/** Feed di un capitolo dopo la validazione della forma. */
export type ChapterFeedDraftInput = z.infer<typeof chapterFeedDraftSchema>;

/** Corpo con cui il server MCP salva il feed di un capitolo. */
export const saveChapterFeedRequestSchema = z.strictObject({
  promptVersion: promptVersionSchema,
  /** Modalità per cui è stato generato: se nel frattempo è cambiata, l'API rifiuta. */
  mode: z.enum(['study', 'read']),
  feed: chapterFeedDraftSchema,
});

/** Salvataggio del feed di un capitolo. */
export type SaveChapterFeedRequest = z.infer<typeof saveChapterFeedRequestSchema>;

/** Corpo con cui il server MCP segnala un capitolo che non si riesce a elaborare. */
export const chapterErrorRequestSchema = z.strictObject({
  error: line(1000),
});

type Assert<T extends true> = T;

/** Verifica a tempo di compilazione: il feed accettato dallo schema è un feed del dominio. */
export type ChapterFeedMatchesDomain = Assert<
  ChapterFeedDraftInput extends ChapterFeedDraft ? true : false
>;

/** Corpo massimo delle richieste sui libri dalla web app (200 capitoli con titolo: ~100 KB). */
export const MAX_BOOK_REQUEST_BYTES = 128 * 1024;

/** Corpo massimo del salvataggio del feed di un capitolo (due lingue e paragrafi: ~100 KB). */
export const MAX_CHAPTER_FEED_BYTES = 512 * 1024;

// ---------------------------------------------------------------------------
// Risposte dell'API, validate dal server MCP e dall'app
// ---------------------------------------------------------------------------

const bookModeSchema = z.enum(['study', 'read']);

/** Avanzamento dell'elaborazione di un libro. */
export const bookProgressSchema = z.object({
  ready: z.number().int().min(0),
  total: z.number().int().min(0),
  failed: z.number().int().min(0),
  status: z.enum(['new', 'processing', 'ready']),
});

/** Libro salvato, come lo restituisce l'API. */
export const storedBookSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  author: z.string().nullable(),
  format: z.enum(['pdf', 'epub']),
  mode: bookModeSchema,
  clipLength: z.enum(['short', 'medium', 'long']),
  language: z.string(),
  pageCount: z.number().int().nullable(),
  fileBytes: z.number().int(),
  fingerprint: z.string(),
  coverPath: z.string().nullable(),
  /** C'è una copia completa del file sul server (ADR 0027); assente nelle risposte più vecchie. */
  fileOnServer: z.boolean().default(false),
  createdAt: z.string(),
  updatedAt: z.string(),
});

/** Capitolo salvato. */
export const storedChapterSchema = z.object({
  id: z.uuid(),
  position: z.number().int().min(0),
  title: z.string(),
  pageStart: z.number().int().optional(),
  pageEnd: z.number().int().optional(),
  href: z.string().optional(),
  included: z.boolean(),
  status: z.enum(['pending', 'ready', 'error']),
});

/** Libro nella libreria. */
export const bookSummarySchema = storedBookSchema.extend({ progress: bookProgressSchema });

/** Libro con i capitoli. */
export const bookDetailSchema = bookSummarySchema.extend({
  chapters: z.array(storedChapterSchema),
});

/** Risposta di `GET /api/books`. */
export const booksResponseSchema = z.object({ books: z.array(bookSummarySchema) });

/** Risposta di `GET /api/books/{id}` e `GET /api/generation/books/{id}`. */
export const bookResponseSchema = z.object({ book: bookDetailSchema });

/** Risposta di `GET /api/generation/books`. */
export const booksToProcessResponseSchema = z.object({
  books: z.array(
    z.object({
      book: storedBookSchema,
      progress: bookProgressSchema,
      nextChapter: storedChapterSchema,
    }),
  ),
});

/** Risposta di `POST /api/generation/books`. */
export const bookCreatedResponseSchema = z.object({
  bookId: z.uuid(),
  created: z.boolean(),
});

/** Risposta di `PUT /api/generation/books/{id}/chapters/{n}`. */
export const chapterSavedResponseSchema = z.object({ progress: bookProgressSchema });

/** Risposta di `GET /api/books/{id}/chapters/{n}`. */
export const chapterFeedResponseSchema = z.object({
  chapter: z.object({
    bookId: z.uuid(),
    position: z.number().int(),
    title: z.string(),
    mode: bookModeSchema,
    promptVersion: z.string(),
    generatedAt: z.string(),
    feed: chapterFeedDraftSchema.extend({ mode: bookModeSchema }),
  }),
});

/** Risposta a una parte del file salvata o all'ultima (ADR 0027). */
export const filePartSavedResponseSchema = z.object({ saved: z.literal(true) });

/** Risposta alla chiusura del caricamento: il file è sul server. */
export const fileCompletedResponseSchema = z.object({ fileOnServer: z.literal(true) });
