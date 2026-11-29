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
