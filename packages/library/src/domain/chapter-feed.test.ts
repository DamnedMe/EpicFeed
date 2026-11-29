import { describe, expect, it } from 'vitest';
import { checkChapterFeed } from './chapter-feed.js';
import { card, passage, readFeed, studyFeed } from '../testing.js';

const pdf = { format: 'pdf' as const, pageStart: 10, pageEnd: 20 };

describe('checkChapterFeed', () => {
  it('accetta i feed validi delle due modalità', () => {
    expect(checkChapterFeed(readFeed, { ...pdf, mode: 'read' })).toEqual([]);
    expect(checkChapterFeed(studyFeed, { ...pdf, mode: 'study' })).toEqual([]);
  });

  it('accetta un EPUB senza pagine e rifiuta le pagine', () => {
    const epub = { ...readFeed, passages: [passage('a'), passage('b'), passage('c')] };
    expect(checkChapterFeed(epub, { mode: 'read', format: 'epub' })).toEqual([]);
    expect(
      checkChapterFeed(readFeed, { mode: 'read', format: 'epub' }).map((issue) => issue.path),
    ).toEqual(['passages[0].page', 'passages[1].page', 'passages[2].page']);
  });

  it('segnala passaggi troppo pochi, ripetuti, fuori pagina o non presenti nel paragrafo', () => {
    const issues = checkChapterFeed(
      {
        ...readFeed,
        passages: [
          passage('p1', 9),
          { ...passage('p1', 11), quote: 'Frase inventata' },
          { ...passage('P_X', 12), quote: 'UN  HEAP binario\nè un albero quasi completo.' },
        ],
      },
      { ...pdf, mode: 'read' },
    );
    expect(issues.map((issue) => issue.path)).toEqual([
      'passages[0].page',
      'passages[1].id',
      'passages[1].quote',
      'passages[2].id',
    ]);
    const few = checkChapterFeed(
      { ...readFeed, passages: [passage('p1', 10)] },
      { ...pdf, mode: 'read' },
    );
    expect(few[0]?.path).toBe('passages');
  });

  it('in sola lettura rifiuta schede e domande', () => {
    expect(
      checkChapterFeed(studyFeed, { ...pdf, mode: 'read' }).map((issue) => issue.path),
    ).toEqual(['cards']);
  });

  it('in studio applica le regole del feed delle lezioni e le pagine delle schede', () => {
    const issues = checkChapterFeed(
      { ...studyFeed, cards: [card('c1'), { ...card('c2'), page: 99 }] },
      { ...pdf, mode: 'study' },
    );
    expect(issues.map((issue) => issue.path)).toEqual(['cards[1].page', 'cards']);
  });

  it('senza pagine del capitolo usa la prima pagina', () => {
    expect(
      checkChapterFeed(
        { ...readFeed, passages: [passage('a', 1), passage('b', 1), passage('c', 2)] },
        { mode: 'read', format: 'pdf' },
      ).map((issue) => issue.path),
    ).toEqual(['passages[2].page']);
  });
});
