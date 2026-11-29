import type { BookDetail } from '@epicfeed/library';
import type { ConceptReviewState, ReviewQuestion } from '@epicfeed/review';
import { conceptId } from '@epicfeed/review';
import type { QuizEntry } from '../feed/model';
import type { CatalogConcept, ReviewCatalog } from '../review/catalog';
import type { ChapterFeed } from './reader-model';
import { bookSubjectId, readerKey } from './reader-model';

/**
 * Catalogo del Ripasso per i libri (M7, ADR 0022, scelta 3): concetti e
 * domande dei capitoli studiati, nella stessa forma del catalogo delle
 * lezioni, così il Ripasso usa gli stessi casi d'uso e le stesse schermate.
 * I «moduli» sono i libri. Funzioni pure, provate senza DOM.
 */

/** Un libro con i feed dei capitoli pronti. */
export interface BookReviewSource {
  readonly book: Pick<BookDetail, 'id' | 'title'>;
  readonly chapters: readonly ChapterFeed[];
}

const BOOK_CONCEPT = /^book:([0-9a-f-]{36}):/;

/**
 * Libri di cui lo studente ha già risposto ad almeno una domanda: solo per
 * questi serve scaricare i capitoli.
 *
 * @param states - Stati di ripasso del dispositivo.
 * @returns Gli id dei libri, senza doppioni.
 */
export function studiedBookIds(states: readonly Pick<ConceptReviewState, 'conceptId'>[]): string[] {
  const ids = new Set<string>();
  for (const state of states) {
    const match = BOOK_CONCEPT.exec(state.conceptId);
    if (match?.[1]) ids.add(match[1]);
  }
  return [...ids];
}

/**
 * Costruisce il catalogo dei libri. Un concetto che compare in più capitoli
 * dello stesso libro è uno solo (chiave con il prefisso del libro).
 *
 * @param sources - Libri con i capitoli.
 * @returns Il catalogo.
 */
export function buildBooksReviewCatalog(sources: readonly BookReviewSource[]): ReviewCatalog {
  const concepts = new Map<string, CatalogConcept & { terms: string[] }>();
  const questions: ReviewQuestion[] = [];
  const questionsById = new Map<string, QuizEntry>();

  sources.forEach(({ book, chapters }, bookIndex) => {
    const subjectId = bookSubjectId(book.id);
    for (const chapter of chapters) {
      const { feed } = chapter;
      for (const concept of feed.concepts) {
        const id = conceptId(subjectId, concept.key);
        if (concepts.has(id)) continue;
        concepts.set(id, {
          id,
          subjectId,
          key: concept.key,
          chapterIndex: bookIndex,
          chapterTitle: book.title,
          lessonTitle: chapter.title,
          name: concept.name,
          description: concept.description,
          terms: [],
        });
      }
      for (const card of feed.cards) {
        for (const key of card.conceptKeys) {
          const target = concepts.get(conceptId(subjectId, key));
          if (!target) continue;
          for (const term of card.terms) if (!target.terms.includes(term)) target.terms.push(term);
        }
      }
      for (const quiz of feed.quiz) {
        const id = conceptId(subjectId, quiz.conceptKey);
        if (!concepts.has(id)) continue;
        // Stessa chiave del lettore: la risposta data leggendo e quella del ripasso coincidono.
        const key = readerKey(book.id, chapter.position, 'quiz', quiz.id);
        questions.push({ id: key, conceptId: id });
        questionsById.set(key, {
          type: 'quiz',
          key,
          chapterIndex: bookIndex,
          chapterTitle: book.title,
          lessonId: `${book.id}:${String(chapter.position)}`,
          lessonTitle: chapter.title,
          lessonPortalUrl: '',
          quiz,
          batch: { position: 1, size: 1 },
        });
      }
    }
  });

  const list = [...concepts.values()];
  return {
    subjectId: 'books',
    concepts: list,
    conceptsById: new Map(list.map((concept) => [concept.id, concept])),
    questions,
    questionsById,
    chapterTitles: sources.map(({ book }) => book.title),
  };
}
