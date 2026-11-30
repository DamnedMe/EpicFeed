/**
 * Dati di prova dei test del pacchetto: un feed di capitolo valido per le due
 * modalità. Escluso dalla build.
 */
import type { ConceptKey } from '@epicfeed/feed';
import type { BookCard, BookPassage, ChapterFeedDraft } from './domain/chapter-feed.js';

const heap = 'heap' as ConceptKey;

/**
 * Passaggio valido alla pagina indicata.
 *
 * @param id - Id del passaggio.
 * @param page - Pagina del PDF (omessa per l'EPUB).
 * @returns Il passaggio.
 */
export function passage(id: string, page?: number): BookPassage {
  return {
    id,
    quote: 'Un heap binario è un albero quasi completo.',
    translation: {
      it: 'Un heap binario è un albero quasi completo.',
      en: 'A binary heap is an almost complete tree.',
    },
    idea: {
      it: 'La forma dell’albero permette di salvarlo in un array.',
      en: 'The shape of the tree lets us store it in an array.',
    },
    ...(page === undefined ? {} : { page }),
    context:
      'Prima di parlare di code con priorità serve una struttura. Un heap binario è un albero quasi completo. Ogni livello è pieno tranne l’ultimo.',
  };
}

/**
 * Scheda valida.
 *
 * @param id - Id della scheda.
 * @returns La scheda.
 */
export function card(id: string): BookCard {
  return {
    id,
    kind: 'concept',
    title: { it: 'Heap binario', en: 'Binary heap' },
    keyPoint: { it: 'Un heap è un albero quasi completo', en: 'A heap is an almost complete tree' },
    body: {
      it: 'Ogni livello è pieno tranne l’ultimo, riempito da sinistra.',
      en: 'Every level is full except the last, filled from the left.',
    },
    terms: ['heap'],
    conceptKeys: [heap],
  };
}

/** Feed valido di un capitolo in sola lettura (PDF, pagine 10–20). */
export const readFeed: ChapterFeedDraft = {
  idea: {
    it: 'Gli heap rendono veloci le code con priorità.',
    en: 'Heaps make priority queues fast.',
  },
  passages: [passage('p1', 10), passage('p2', 12), passage('p3', 20)],
  cards: [],
  quiz: [],
  concepts: [],
};

/** Feed valido di un capitolo da studiare (PDF, pagine 10–20). */
export const studyFeed: ChapterFeedDraft = {
  ...readFeed,
  cards: [card('c1'), card('c2'), { ...card('c3'), page: 15 }],
  quiz: [
    {
      id: 'q1',
      kind: 'true_false',
      question: { it: 'Un heap è sempre completo?', en: 'Is a heap always complete?' },
      explanation: {
        it: 'Quasi completo: l’ultimo livello può non esserlo.',
        en: 'Almost: the last level may not be.',
      },
      conceptKey: heap,
      difficulty: 1,
      cardId: 'c1',
      answer: false,
    },
    {
      id: 'q2',
      kind: 'multiple_choice',
      question: { it: 'Dove si salva un heap?', en: 'Where is a heap stored?' },
      explanation: {
        it: 'In un array, grazie alla forma.',
        en: 'In an array, thanks to its shape.',
      },
      conceptKey: heap,
      difficulty: 2,
      cardId: 'c2',
      options: { it: ['Array', 'Lista', 'Grafo'], en: ['Array', 'List', 'Graph'] },
      correctIndex: 0,
    },
  ],
  concepts: [
    {
      key: heap,
      name: { it: 'Heap binario', en: 'Binary heap' },
      description: {
        it: 'Albero quasi completo con ordine tra padre e figli.',
        en: 'Almost complete tree ordered between parent and children.',
      },
    },
  ],
};
