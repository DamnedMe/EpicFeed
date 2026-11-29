import { describe, expect, it } from 'vitest';
import {
  bookSubjectId,
  buildChapterEntries,
  cardContext,
  chapterToOpen,
  entryPage,
  ideaContext,
  isBookSubject,
  nextReadyChapter,
  passageContext,
  passageTranslation,
  positionCaption,
  readerKey,
  splitContext,
} from './reader-model';
import { FIXTURE_BOOK_ID, fixtureBook, fixtureChapter } from './testing/chapter-fixture';

const chapters = fixtureBook.chapters;

/** Elemento di un elenco che il test sa esserci. */
function at<T>(list: readonly T[], index: number): T {
  const item = list[index];
  if (item === undefined) throw new Error(`Manca l'elemento ${String(index)}`);
  return item;
}
const firstChapter = at(chapters, 0);

describe('buildChapterEntries', () => {
  it('in studio: idea, schede e domande, passaggi, fine', () => {
    const entries = buildChapterEntries(fixtureBook, fixtureChapter(0));
    expect(entries.map((entry) => entry.type)).toEqual([
      'idea',
      'card',
      'quiz',
      'passage',
      'passage',
      'end',
    ]);
    const card = entries[1];
    expect(card?.type === 'card' && card.entry.card.origin).toBe('reading');
    expect(card?.type === 'card' && card.page).toBe(4);
    expect(card?.key).toBe(`${FIXTURE_BOOK_ID}:0:card:heap-binario`);
    const quiz = entries[2];
    expect(quiz?.type === 'quiz' && quiz.entry.key).toBe(quiz?.key);
    const end = entries.at(-1);
    expect(end?.type === 'end' && end.next?.position).toBe(1);
  });

  it('in lettura: idea, passaggi numerati, fine senza capitoli dopo l’ultimo pronto', () => {
    const entries = buildChapterEntries(fixtureBook, fixtureChapter(1, 'read'));
    expect(entries.map((entry) => entry.type)).toEqual(['idea', 'passage', 'passage', 'end']);
    const second = entries[2];
    expect(second?.type === 'passage' && [second.index, second.total]).toEqual([1, 2]);
    const end = entries.at(-1);
    expect(end?.type === 'end' && end.next).toBeNull();
  });
});

describe('capitoli', () => {
  it('nextReadyChapter salta quelli non pronti o esclusi', () => {
    expect(nextReadyChapter(fixtureBook, -1)?.position).toBe(0);
    const book = {
      ...fixtureBook,
      chapters: [{ ...firstChapter, included: false }, ...chapters.slice(1)],
    };
    expect(nextReadyChapter(book, -1)?.position).toBe(1);
  });

  it('chapterToOpen: chiesto, poi salvato, poi il primo pronto', () => {
    expect(chapterToOpen(fixtureBook, 1, 0)?.position).toBe(1);
    expect(chapterToOpen(fixtureBook, 2, 1)?.position).toBe(1);
    expect(chapterToOpen(fixtureBook, null, null)?.position).toBe(0);
    const none = {
      ...fixtureBook,
      chapters: chapters.map((chapter) => ({ ...chapter, status: 'pending' as const })),
    };
    expect(chapterToOpen(none, null, null)).toBeNull();
  });
});

describe('testi', () => {
  const entries = buildChapterEntries(fixtureBook, fixtureChapter(0));

  it('chiavi e materia del ripasso con il prefisso del libro', () => {
    expect(readerKey('b', 2, 'idea')).toBe('b:2:idea');
    expect(readerKey('b', 2, 'passage', 'x')).toBe('b:2:passage:x');
    expect(bookSubjectId('b')).toBe('book:b');
    expect(isBookSubject('book:b')).toBe(true);
    expect(isBookSubject('80000000-0000-4000-8000-000000000001')).toBe(false);
  });

  it('pagina e riga di posizione', () => {
    expect(entryPage(entries[3], firstChapter)).toBe(3);
    expect(entryPage(entries[1], firstChapter)).toBe(4);
    expect(entryPage(entries[0], firstChapter)).toBe(1);
    expect(entryPage(undefined, null)).toBeNull();
    expect(positionCaption(1, 41)).toBe('cap. 2 · p. 41');
    expect(positionCaption(0, null)).toBe('cap. 1');
  });

  it('la traduzione si mostra solo se il libro è in un’altra lingua', () => {
    const passage = at(fixtureChapter(0).feed.passages, 0);
    expect(passageTranslation(passage, 'it', 'it')).toBeNull();
    expect(passageTranslation(passage, 'it', 'en')).toBe(`EN: ${passage.quote}`);
  });

  it('splitContext evidenzia la citazione anche con spazi e maiuscole diversi', () => {
    expect(splitContext('Prima. Un  heap\nè bello. Dopo.', 'un heap è bello.')).toEqual({
      before: 'Prima. ',
      match: 'Un  heap\nè bello.',
      after: ' Dopo.',
    });
    expect(splitContext('Niente qui.', 'assente')).toEqual({
      before: 'Niente qui.',
      match: '',
      after: '',
    });
    expect(splitContext('Testo.', '   ')).toEqual({ before: 'Testo.', match: '', after: '' });
  });

  it('contesti per Chiedi a Claude: passaggio, scheda, idea', () => {
    const chapter = fixtureChapter(0);
    const passage = passageContext(fixtureBook, chapter, at(chapter.feed.passages, 0));
    expect(passage.lessonTitle).toBe('Heap binari');
    expect(passage.text.en).toContain('Prima della citazione');
    const cardEntry = entries[1];
    if (cardEntry?.type !== 'card') throw new Error('scheda attesa');
    const card = cardContext(fixtureBook, chapter, cardEntry.entry);
    expect(card.concepts).toHaveLength(1);
    expect(card.text.it).toContain('albero quasi completo');
    expect(ideaContext(fixtureBook, chapter).text).toEqual(chapter.feed.idea);
  });
});
