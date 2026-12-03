import type { BookDetail } from '@epicfeed/library';
import type { ChapterFeed } from '../reader-model';

/**
 * Dati di prova del lettore dei libri: un libro PDF da studiare con due
 * capitoli pronti e uno da elaborare, e il feed del primo capitolo. Usati dai
 * test e dal banco di prova di Playwright.
 */

export const FIXTURE_BOOK_ID = '80000000-0000-4000-8000-0000000000aa';

/** Passaggio con la citazione presa dal paragrafo. */
function passage(id: string, quote: string, page: number) {
  return {
    id,
    quote,
    translation: { it: quote, en: `EN: ${quote}` },
    idea: { it: `Perché conta: ${id}.`, en: `Why it matters: ${id}.` },
    page,
    context: `Prima della citazione. ${quote} Dopo la citazione.`,
  };
}

export const fixtureBook: BookDetail = {
  id: FIXTURE_BOOK_ID,
  title: 'Heaps and Priority Queues',
  author: 'Ada Lovelace',
  format: 'pdf',
  mode: 'study',
  clipLength: 'short',
  language: 'it',
  pageCount: 40,
  fileBytes: 4096,
  fingerprint: 'b'.repeat(64),
  coverPath: null,
  fileOnServer: false,
  createdAt: '2026-11-29T10:00:00.000Z',
  updatedAt: '2026-11-29T10:00:00.000Z',
  progress: { ready: 2, total: 3, failed: 0, status: 'processing' },
  chapters: [
    {
      id: '90000000-0000-4000-8000-000000000001',
      position: 0,
      title: 'Heap binari',
      pageStart: 1,
      pageEnd: 14,
      included: true,
      status: 'ready',
    },
    {
      id: '90000000-0000-4000-8000-000000000002',
      position: 1,
      title: 'Heapsort',
      pageStart: 15,
      pageEnd: 30,
      included: true,
      status: 'ready',
    },
    {
      id: '90000000-0000-4000-8000-000000000003',
      position: 2,
      title: 'Code con priorità',
      pageStart: 31,
      pageEnd: 40,
      included: true,
      status: 'pending',
    },
  ],
};

/**
 * Feed di prova di un capitolo.
 *
 * @param position - Capitolo.
 * @param mode - Modalità.
 * @returns Il feed come lo restituisce l'API.
 */
export function fixtureChapter(position: number, mode: 'study' | 'read' = 'study'): ChapterFeed {
  const heap = 'heap' as ChapterFeed['feed']['concepts'][number]['key'];
  const study = mode === 'study';
  return {
    bookId: FIXTURE_BOOK_ID,
    position,
    title: position === 0 ? 'Heap binari' : 'Heapsort',
    mode,
    promptVersion: 'books-1',
    generatedAt: '2026-11-29T11:00:00.000Z',
    feed: {
      mode,
      idea: {
        it: 'Gli heap rendono veloci le code con priorità.',
        en: 'Heaps make priority queues fast.',
      },
      passages: [
        passage('forma', 'Un heap binario è un albero quasi completo.', 3),
        passage('array', 'La forma permette di salvarlo in un array.', 7),
      ],
      cards: study
        ? [
            {
              id: 'heap-binario',
              kind: 'concept',
              title: { it: 'Heap binario', en: 'Binary heap' },
              keyPoint: {
                it: 'Un heap è un albero quasi completo',
                en: 'A heap is an almost complete tree',
              },
              body: {
                it: 'Ogni livello è pieno tranne l’ultimo, riempito da sinistra.',
                en: 'Every level is full except the last, filled from the left.',
              },
              terms: ['heap'],
              conceptKeys: [heap],
              page: 4,
            },
          ]
        : [],
      quiz: study
        ? [
            {
              id: 'completo',
              kind: 'true_false',
              question: { it: 'Un heap è sempre completo?', en: 'Is a heap always complete?' },
              explanation: {
                it: 'Quasi completo: l’ultimo livello può non esserlo.',
                en: 'Almost: the last level may not be.',
              },
              conceptKey: heap,
              difficulty: 1,
              answer: false,
            },
          ]
        : [],
      concepts: study
        ? [
            {
              key: heap,
              name: { it: 'Heap binario', en: 'Binary heap' },
              description: {
                it: 'Albero quasi completo con ordine tra padre e figli.',
                en: 'Almost complete tree ordered between parent and children.',
              },
            },
          ]
        : [],
    },
  };
}
