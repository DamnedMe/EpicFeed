import { describe, expect, it } from 'vitest';
import {
  answerPoints,
  buildStudySequence,
  DEFAULT_SESSION_MINUTES,
  POINTS,
  quizReadyAt,
  sessionMs,
} from './study-session.js';

let cardCount = 0;
const card = (...conceptKeys: string[]) => ({ id: `k${String(cardCount++)}`, conceptKeys });
const quiz = (conceptKey: string, cardId?: string) => ({ conceptKey, cardId });

const short = (items: ReturnType<typeof buildStudySequence>) =>
  items.map((item) =>
    item.type === 'card'
      ? `c${item.index}`
      : `q${item.index}(${item.batch.position}/${item.batch.size})`,
  );

/** Schede con id `k0`, `k1`, … nell'ordine dato. */
const cards = (...concepts: string[][]) =>
  concepts.map((keys, index) => ({ id: `k${String(index)}`, conceptKeys: keys }));

describe('quizReadyAt', () => {
  it("usa la scheda indicata, altrimenti l'ultima scheda del concetto", () => {
    const lessonCards = cards(['a'], ['b'], ['a']);
    expect(quizReadyAt(quiz('a', 'k0'), lessonCards)).toBe(0);
    expect(quizReadyAt(quiz('a'), lessonCards)).toBe(2);
    expect(quizReadyAt(quiz('a', 'sconosciuta'), lessonCards)).toBe(2);
    expect(quizReadyAt(quiz('z'), lessonCards)).toBeNull();
  });
});

describe('buildStudySequence', () => {
  it('dopo ogni tre schede fa fino a tre domande, prima quelle appena sbloccate', () => {
    const items = buildStudySequence([
      {
        lessonId: 'L1',
        cards: cards(['a'], ['b'], ['c'], ['d'], ['e'], ['f'], ['g']),
        quiz: [
          quiz('a', 'k0'),
          quiz('e', 'k4'),
          quiz('b', 'k1'),
          quiz('d', 'k3'),
          quiz('a', 'k0'),
          quiz('c', 'k2'),
          quiz('g', 'k6'),
        ],
      },
    ]);
    expect(short(items)).toEqual([
      'c0',
      'c1',
      'c2',
      // Sbloccate da k0, k1, k2: le prime tre nell'ordine del quiz.
      'q0(1/3)',
      'q2(2/3)',
      'q4(3/3)',
      'c3',
      'c4',
      'c5',
      // Prima quelle sbloccate da k3 e k4, poi quella rimasta indietro (k2).
      'q1(1/3)',
      'q3(2/3)',
      'q5(3/3)',
      'c6',
      'q6(1/1)',
    ]);
  });

  it('non chiede nulla prima della scheda che spiega la risposta', () => {
    const items = buildStudySequence([
      {
        lessonId: 'L1',
        // Il concetto a torna nella scheda k4: senza cardId la domanda aspetta quella.
        cards: cards(['a'], ['b'], ['c'], ['d'], ['a']),
        quiz: [quiz('a'), quiz('b', 'k1'), quiz('z')],
      },
    ]);
    // La domanda su z (nessuna scheda) resta fuori.
    expect(short(items)).toEqual(['c0', 'c1', 'c2', 'q1(1/1)', 'c3', 'c4', 'q0(1/1)']);
  });

  it('a fine lezione fa tutte le domande rimaste, a gruppi di tre', () => {
    const items = buildStudySequence([
      {
        lessonId: 'L1',
        cards: cards(['a'], ['b']),
        quiz: [quiz('b'), quiz('b'), quiz('a'), quiz('b'), quiz('a')],
      },
    ]);
    expect(short(items)).toEqual([
      'c0',
      'c1',
      'q0(1/3)',
      'q1(2/3)',
      'q2(3/3)',
      'q3(1/2)',
      'q4(2/2)',
    ]);
  });

  it('chiude la lezione con le domande rimaste e salta le lezioni senza domande', () => {
    const items = buildStudySequence([
      { lessonId: 'L1', cards: [card('x'), card('y')], quiz: [quiz('x')] },
      { lessonId: 'L2', cards: [card('a')], quiz: [quiz('a')] },
      { lessonId: 'L3', cards: [card('a'), card('b'), card('c')], quiz: [] },
    ]);
    expect(items).toEqual([
      { type: 'card', lessonId: 'L1', index: 0 },
      { type: 'card', lessonId: 'L1', index: 1 },
      { type: 'quiz', lessonId: 'L1', index: 0, batch: { position: 1, size: 1 } },
      { type: 'card', lessonId: 'L2', index: 0 },
      { type: 'quiz', lessonId: 'L2', index: 0, batch: { position: 1, size: 1 } },
      { type: 'card', lessonId: 'L3', index: 0 },
      { type: 'card', lessonId: 'L3', index: 1 },
      { type: 'card', lessonId: 'L3', index: 2 },
    ]);
  });
});

describe('answerPoints', () => {
  it('aggiunge il bonus di serie fino al tetto', () => {
    expect(answerPoints(1)).toBe(POINTS.answer);
    expect(answerPoints(2)).toBe(12);
    expect(answerPoints(9)).toBe(POINTS.answer + POINTS.streakMax);
    expect(answerPoints(0)).toBe(POINTS.answer);
  });
});

describe('sessionMs', () => {
  it('usa la durata scelta, 20 minuti di base', () => {
    expect(DEFAULT_SESSION_MINUTES).toBe(20);
    expect(sessionMs(5)).toBe(300_000);
    expect(sessionMs(25)).toBe(1_500_000);
  });

  it('torna alla durata predefinita con un valore fuori elenco', () => {
    expect(sessionMs(7)).toBe(1_200_000);
    expect(sessionMs(Number.NaN)).toBe(1_200_000);
  });
});
