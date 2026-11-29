/**
 * Feed di un capitolo di un libro (ADR 0022): l'idea chiave del capitolo e i
 * passaggi in entrambe le modalità; in *Studiare* anche schede, domande e
 * concetti, con le stesse regole delle lezioni. Ogni testo è in italiano e in
 * inglese (scelta 2); le citazioni restano anche nella lingua del libro.
 */
import type { LessonPartId } from '@epicfeed/shared';
import type { Bilingual, Concept, FeedCard, FeedIssue, QuizItem } from '@epicfeed/feed';
import { SLUG_PATTERN, checkLessonFeed } from '@epicfeed/feed';
import type { BookFormat, BookMode } from './book.js';

/** Scheda di studio di un libro: come quella di una lezione, con la pagina al posto della parte. */
export type BookCard = Omit<FeedCard, 'sourcePartId' | 'origin'> & {
  /** Pagina del PDF da cui viene; assente per l'EPUB. */
  readonly page?: number | undefined;
};

/** Passaggio chiave del capitolo (scelta 4: *Pagina* mostra riferimento e paragrafo). */
export interface BookPassage {
  readonly id: string;
  /** Citazione testuale, nella lingua del libro. */
  readonly quote: string;
  /** La citazione in italiano e in inglese (una delle due coincide con l'originale). */
  readonly translation: Bilingual;
  /** Perché il passaggio conta. */
  readonly idea: Bilingual;
  /** Pagina del PDF; assente per l'EPUB. */
  readonly page?: number | undefined;
  /** Paragrafo intero da cui viene la citazione, nella lingua del libro. */
  readonly context: string;
}

/** Feed di un capitolo come lo produce Claude. */
export interface ChapterFeedDraft {
  /** L'idea chiave del capitolo. */
  readonly idea: Bilingual;
  readonly passages: readonly BookPassage[];
  /** Vuoti in *Solo leggere*. */
  readonly cards: readonly BookCard[];
  readonly quiz: readonly QuizItem[];
  readonly concepts: readonly Concept[];
}

/** Quantità per capitolo. Schede, domande e concetti seguono `FEED_LIMITS` del feed. */
export const CHAPTER_FEED_LIMITS = {
  passages: { min: 3, max: 15 },
  quote: 600,
  context: 3000,
  idea: 600,
} as const;

/** Dove sta il capitolo nel libro: serve a controllare le pagine. */
export interface ChapterCheckContext {
  readonly mode: BookMode;
  readonly format: BookFormat;
  readonly pageStart?: number | undefined;
  readonly pageEnd?: number | undefined;
}

/**
 * Parte fittizia con cui le schede del libro passano dai controlli del feed
 * delle lezioni: i libri non hanno parti, tutte le altre regole valgono uguali.
 */
const BOOK_PART = '00000000-0000-4000-8000-000000000000' as LessonPartId;

/**
 * Confronta due testi ignorando spazi, a capo e maiuscole: la citazione deve
 * comparire nel paragrafo, anche se Claude ha ricomposto gli a capo.
 *
 * @param text - Testo.
 * @returns Il testo compattato.
 */
function compact(text: string): string {
  return text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Controlla le regole di un feed di capitolo che la sola forma non garantisce.
 * Come `checkLessonFeed`, non lancia: restituisce tutti i problemi, così il
 * server MCP li mostra a Claude in una volta.
 *
 * @param draft - Feed già validato nella forma.
 * @param context - Modalità del libro e pagine del capitolo.
 * @returns I problemi; vuoto se il feed è coerente.
 */
export function checkChapterFeed(
  draft: ChapterFeedDraft,
  context: ChapterCheckContext,
): FeedIssue[] {
  const issues: FeedIssue[] = [];
  const add = (path: string, message: string): void => {
    issues.push({ path, message });
  };

  const { min, max } = CHAPTER_FEED_LIMITS.passages;
  if (draft.passages.length < min || draft.passages.length > max) {
    add(
      'passages',
      `Servono da ${String(min)} a ${String(max)} passaggi, ricevuti ${String(draft.passages.length)}`,
    );
  }
  const ids = new Set<string>();
  draft.passages.forEach((passage, i) => {
    const path = `passages[${String(i)}]`;
    if (!SLUG_PATTERN.test(passage.id))
      add(`${path}.id`, `"${passage.id}" deve essere in kebab-case`);
    if (ids.has(passage.id)) add(`${path}.id`, `Id ripetuto: ${passage.id}`);
    ids.add(passage.id);
    if (!compact(passage.context).includes(compact(passage.quote))) {
      add(`${path}.quote`, 'La citazione deve comparire, identica, nel paragrafo (context)');
    }
    checkPage(passage.page, `${path}.page`, context, add);
  });

  if (context.mode === 'read') {
    if (draft.cards.length + draft.quiz.length + draft.concepts.length > 0) {
      add(
        'cards',
        'Un libro in sola lettura ha solo idea e passaggi: niente schede, domande o concetti',
      );
    }
    return issues;
  }

  draft.cards.forEach((card, i) => {
    checkPage(card.page, `cards[${String(i)}].page`, context, add);
  });
  const lessonIssues = checkLessonFeed(
    {
      cards: draft.cards.map((card) => ({
        ...card,
        sourcePartId: BOOK_PART,
        origin: 'reading' as const,
      })),
      quiz: draft.quiz,
      concepts: draft.concepts,
      glossary: [],
    },
    { partIds: new Set([BOOK_PART]) },
  );
  return [...issues, ...lessonIssues];
}

/**
 * Una pagina deve stare nel capitolo per il PDF e mancare per l'EPUB.
 *
 * @param page - Pagina indicata.
 * @param path - Percorso dell'elemento.
 * @param context - Formato e pagine del capitolo.
 * @param add - Raccoglie il problema.
 */
function checkPage(
  page: number | undefined,
  path: string,
  context: ChapterCheckContext,
  add: (path: string, message: string) => void,
): void {
  if (context.format === 'epub') {
    if (page !== undefined) add(path, "L'EPUB non ha pagine: ometti page");
    return;
  }
  if (page === undefined) return;
  const start = context.pageStart ?? 1;
  const end = context.pageEnd ?? start;
  if (page < start || page > end) {
    add(path, `La pagina ${String(page)} è fuori dal capitolo (${String(start)}–${String(end)})`);
  }
}
