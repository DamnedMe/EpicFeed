import type { StudyContext } from '@epicfeed/assistant';
import type { BookDetail, chapterFeedResponseSchema } from '@epicfeed/library';
import type { LessonPartId } from '@epicfeed/shared';
import type * as z from 'zod';
import type { StudyLanguage } from '@epicfeed/feed';
import { buildStudySequence } from '@epicfeed/feed';
import type { CardEntry, FeedCardData, QuizEntry } from '../feed/model';

/**
 * Modello del lettore dei libri (M7, ADR 0022): trasforma il feed di un
 * capitolo negli elementi da scorrere, come `buildEntries` fa per le lezioni.
 * Funzioni pure, provate senza DOM.
 *
 * Ordine: l'idea chiave del capitolo; in *Studiare* le schede e le domande
 * nell'ordine del feed delle lezioni (`buildStudySequence`); i passaggi
 * chiave; la fine del capitolo con il successivo.
 */

/** Capitolo del libro. */
export type BookChapter = BookDetail['chapters'][number];

/** Feed di un capitolo scaricato (`GET /api/books/{id}/chapters/{n}`). */
export type ChapterFeed = z.infer<typeof chapterFeedResponseSchema>['chapter'];

/** Passaggio chiave di un capitolo scaricato. */
export type BookPassage = ChapterFeed['feed']['passages'][number];

/** Parte fittizia delle schede dei libri: i libri non hanno parti sul portale. */
const BOOK_PART = '00000000-0000-4000-8000-000000000000' as LessonPartId;

interface ReaderBase {
  /** Chiave stabile: libro, capitolo, tipo e id nel feed. */
  readonly key: string;
}

/** L'idea chiave del capitolo. */
export interface IdeaEntry extends ReaderBase {
  readonly type: 'idea';
}

/** Un passaggio chiave, con la sua posizione tra i passaggi del capitolo. */
export interface PassageEntry extends ReaderBase {
  readonly type: 'passage';
  readonly passage: BookPassage;
  readonly index: number;
  readonly total: number;
}

/** Una scheda di studio, nella forma delle schede del feed. */
export interface BookCardEntry extends ReaderBase {
  readonly type: 'card';
  readonly entry: CardEntry;
  readonly page: number | null;
}

/** Una domanda, nella forma delle domande del feed. */
export interface BookQuizEntry extends ReaderBase {
  readonly type: 'quiz';
  readonly entry: QuizEntry;
}

/** Fine del capitolo. */
export interface EndEntry extends ReaderBase {
  readonly type: 'end';
  /** Prossimo capitolo pronto, oppure `null` se è l'ultimo. */
  readonly next: BookChapter | null;
}

export type ReaderEntry = IdeaEntry | PassageEntry | BookCardEntry | BookQuizEntry | EndEntry;

/**
 * Materia del ripasso di un libro: le chiavi dei concetti dei libri hanno
 * il prefisso del libro e non si scontrano con quelle delle lezioni (ADR 0022).
 *
 * @param bookId - Libro.
 * @returns L'id usato come materia nel ripasso.
 */
export function bookSubjectId(bookId: string): string {
  return `book:${bookId}`;
}

/**
 * Dice se una materia del ripasso è un libro.
 *
 * @param subjectId - Materia.
 * @returns `true` per i libri.
 */
export function isBookSubject(subjectId: string): boolean {
  return subjectId.startsWith('book:');
}

/**
 * Chiave di un elemento del lettore.
 *
 * @param bookId - Libro.
 * @param position - Capitolo.
 * @param type - Tipo di elemento.
 * @param id - Id nel feed (vuoto per idea e fine).
 * @returns La chiave.
 */
export function readerKey(
  bookId: string,
  position: number,
  type: ReaderEntry['type'],
  id = '',
): string {
  return `${bookId}:${String(position)}:${type}${id ? `:${id}` : ''}`;
}

/**
 * Elementi da scorrere di un capitolo.
 *
 * @param book - Libro con i capitoli.
 * @param chapter - Feed del capitolo.
 * @returns Gli elementi in ordine.
 */
export function buildChapterEntries(book: BookDetail, chapter: ChapterFeed): ReaderEntry[] {
  const { feed, position } = chapter;
  const key = (type: ReaderEntry['type'], id?: string) => readerKey(book.id, position, type, id);
  const base = {
    chapterIndex: position,
    chapterTitle: chapter.title,
    lessonId: `${book.id}:${String(position)}`,
    lessonTitle: book.title,
    lessonPortalUrl: '',
  };
  const entries: ReaderEntry[] = [{ type: 'idea', key: key('idea') }];

  if (feed.mode === 'study') {
    const sequence = buildStudySequence([
      { lessonId: base.lessonId, cards: feed.cards, quiz: feed.quiz },
    ]);
    for (const item of sequence) {
      if (item.type === 'quiz') {
        const quiz = feed.quiz[item.index];
        if (!quiz) continue;
        const itemKey = key('quiz', quiz.id);
        entries.push({
          type: 'quiz',
          key: itemKey,
          entry: { ...base, type: 'quiz', key: itemKey, quiz, batch: item.batch },
        });
        continue;
      }
      const card = feed.cards[item.index];
      if (!card) continue;
      const itemKey = key('card', card.id);
      const { page, ...rest } = card;
      const asFeedCard: FeedCardData = {
        ...rest,
        sourcePartId: BOOK_PART,
        origin: 'reading',
        video: null,
      };
      entries.push({
        type: 'card',
        key: itemKey,
        page: page ?? null,
        entry: { ...base, type: 'card', key: itemKey, card: asFeedCard, source: null, video: null },
      });
    }
  }

  feed.passages.forEach((passage, index) => {
    entries.push({
      type: 'passage',
      key: key('passage', passage.id),
      passage,
      index,
      total: feed.passages.length,
    });
  });
  entries.push({ type: 'end', key: key('end'), next: nextReadyChapter(book, position) });
  return entries;
}

/**
 * Prossimo capitolo incluso e pronto dopo quello indicato.
 *
 * @param book - Libro.
 * @param position - Capitolo attuale (`-1` per partire dall'inizio).
 * @returns Il capitolo, oppure `null`.
 */
export function nextReadyChapter(book: BookDetail, position: number): BookChapter | null {
  return (
    book.chapters.find(
      (chapter) => chapter.position > position && chapter.included && chapter.status === 'ready',
    ) ?? null
  );
}

/**
 * Capitolo da aprire: quello chiesto se è pronto, altrimenti quello salvato,
 * altrimenti il primo pronto.
 *
 * @param book - Libro.
 * @param requested - Capitolo chiesto dall'indirizzo.
 * @param saved - Capitolo dell'ultima lettura.
 * @returns Il capitolo, oppure `null` se nessuno è pronto.
 */
export function chapterToOpen(
  book: BookDetail,
  requested: number | null,
  saved: number | null,
): BookChapter | null {
  const ready = (position: number | null) =>
    position === null
      ? undefined
      : book.chapters.find(
          (chapter) =>
            chapter.position === position && chapter.included && chapter.status === 'ready',
        );
  return ready(requested) ?? ready(saved) ?? nextReadyChapter(book, -1);
}

/**
 * Pagina dell'elemento, per la riga in alto («cap. 2 · p. 41»).
 *
 * @param entry - Elemento.
 * @param chapter - Capitolo (per la prima pagina).
 * @returns La pagina, oppure `null` (EPUB).
 */
export function entryPage(
  entry: ReaderEntry | undefined,
  chapter: BookChapter | null,
): number | null {
  if (entry?.type === 'passage') return entry.passage.page ?? chapter?.pageStart ?? null;
  if (entry?.type === 'card') return entry.page ?? chapter?.pageStart ?? null;
  return chapter?.pageStart ?? null;
}

/**
 * Riga di posizione in alto: capitolo (contato da 1) e pagina.
 *
 * @param position - Capitolo.
 * @param page - Pagina, se il libro è un PDF.
 * @returns Es. «cap. 2 · p. 41».
 */
export function positionCaption(position: number, page: number | null): string {
  return page === null
    ? `cap. ${String(position + 1)}`
    : `cap. ${String(position + 1)} · p. ${String(page)}`;
}

/**
 * Testo del passaggio nella lingua di studio: se il libro è scritto in
 * un'altra lingua, sotto la citazione originale si mostra la traduzione.
 *
 * @param passage - Passaggio.
 * @param bookLanguage - Lingua del libro.
 * @param language - Lingua di studio.
 * @returns La traduzione, oppure `null` se coincide con l'originale.
 */
export function passageTranslation(
  passage: BookPassage,
  bookLanguage: string,
  language: StudyLanguage,
): string | null {
  return bookLanguage === language ? null : passage.translation[language];
}

/**
 * Divide il paragrafo intorno alla citazione, per evidenziarla nel pannello
 * *Pagina*. Il confronto ignora maiuscole e spazi ripetuti come il controllo
 * del server; se la citazione non si trova il paragrafo resta intero.
 *
 * @param context - Paragrafo intero.
 * @param quote - Citazione.
 * @returns Testo prima, citazione, testo dopo.
 */
export function splitContext(
  context: string,
  quote: string,
): { before: string; match: string; after: string } {
  const words = quote
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (words.length === 0 || words[0] === '') return { before: context, match: '', after: '' };
  const found = new RegExp(words.join('\\s+'), 'iu').exec(context);
  if (!found) return { before: context, match: '', after: '' };
  return {
    before: context.slice(0, found.index),
    match: found[0],
    after: context.slice(found.index + found[0].length),
  };
}

/**
 * Contesto per *Chiedi a Claude* su un passaggio: citazione, traduzione,
 * idea e paragrafo. Solo il testo del libro, niente dati dello studente.
 *
 * @param book - Libro.
 * @param chapter - Feed del capitolo.
 * @param passage - Passaggio.
 * @returns Il contesto.
 */
export function passageContext(
  book: Pick<BookDetail, 'title'>,
  chapter: ChapterFeed,
  passage: BookPassage,
): StudyContext {
  const text = (language: StudyLanguage) =>
    [passage.translation[language], passage.idea[language], passage.context]
      .filter(Boolean)
      .join('\n');
  return {
    subjectTitle: book.title,
    lessonTitle: chapter.title,
    title: { it: passage.quote, en: passage.quote },
    text: { it: text('it'), en: text('en') },
    concepts: [],
    glossary: [],
  };
}

/**
 * Contesto per *Chiedi a Claude* su una scheda di un libro: la scheda e i
 * concetti del capitolo che tocca.
 *
 * @param book - Libro.
 * @param chapter - Feed del capitolo.
 * @param entry - Scheda.
 * @returns Il contesto.
 */
export function cardContext(
  book: Pick<BookDetail, 'title'>,
  chapter: ChapterFeed,
  entry: CardEntry,
): StudyContext {
  const card = entry.card;
  const text = (language: StudyLanguage) =>
    [card.keyPoint[language], card.body[language]].filter(Boolean).join('\n');
  return {
    subjectTitle: book.title,
    lessonTitle: chapter.title,
    title: card.title,
    text: { it: text('it'), en: text('en') },
    concepts: chapter.feed.concepts
      .filter((concept) => card.conceptKeys.includes(concept.key))
      .map((concept) => ({ name: concept.name, description: concept.description })),
    glossary: [],
  };
}

/**
 * Contesto per *Chiedi a Claude* sull'idea chiave del capitolo.
 *
 * @param book - Libro.
 * @param chapter - Feed del capitolo.
 * @returns Il contesto.
 */
export function ideaContext(book: Pick<BookDetail, 'title'>, chapter: ChapterFeed): StudyContext {
  return {
    subjectTitle: book.title,
    lessonTitle: chapter.title,
    title: { it: chapter.title, en: chapter.title },
    text: chapter.feed.idea,
    concepts: chapter.feed.concepts.map((concept) => ({
      name: concept.name,
      description: concept.description,
    })),
    glossary: [],
  };
}
