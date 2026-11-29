import { describe, expect, it, vi } from 'vitest';
import { buildBooksReviewCatalog, studiedBookIds } from './review-catalog';
import { loadBookReviewSources } from './review-sources';
import { FIXTURE_BOOK_ID, fixtureBook, fixtureChapter } from './testing/chapter-fixture';

const json = (body: unknown, status = 200) => Promise.resolve(Response.json(body, { status }));

describe('catalogo del Ripasso dei libri', () => {
  it('studiedBookIds legge i libri dalle chiavi dei concetti', () => {
    expect(
      studiedBookIds([
        { conceptId: `book:${FIXTURE_BOOK_ID}:heap` },
        { conceptId: `book:${FIXTURE_BOOK_ID}:array` },
        { conceptId: '80000000-0000-4000-8000-000000000001:stack' },
      ]),
    ).toEqual([FIXTURE_BOOK_ID]);
  });

  it('concetti con il prefisso del libro, una domanda per quiz, i libri come moduli', () => {
    const catalog = buildBooksReviewCatalog([
      {
        book: { id: FIXTURE_BOOK_ID, title: 'Heaps' },
        chapters: [fixtureChapter(0), fixtureChapter(1)],
      },
    ]);
    expect(catalog.concepts).toHaveLength(1);
    const concept = catalog.concepts[0];
    expect(concept).toMatchObject({
      id: `book:${FIXTURE_BOOK_ID}:heap`,
      subjectId: `book:${FIXTURE_BOOK_ID}`,
      chapterIndex: 0,
      chapterTitle: 'Heaps',
      lessonTitle: 'Heap binari',
      terms: ['heap'],
    });
    expect(catalog.questions.map((question) => question.id)).toEqual([
      `${FIXTURE_BOOK_ID}:0:quiz:completo`,
      `${FIXTURE_BOOK_ID}:1:quiz:completo`,
    ]);
    expect(catalog.questionsById.get(`${FIXTURE_BOOK_ID}:1:quiz:completo`)?.lessonTitle).toBe(
      'Heapsort',
    );
    expect(catalog.chapterTitles).toEqual(['Heaps']);
  });

  it('una domanda su un concetto che il capitolo non dichiara resta fuori', () => {
    const chapter = fixtureChapter(0);
    const orphan = { ...chapter, feed: { ...chapter.feed, concepts: [] } };
    const catalog = buildBooksReviewCatalog([
      { book: { id: FIXTURE_BOOK_ID, title: 'Heaps' }, chapters: [orphan] },
    ]);
    expect(catalog.questions).toEqual([]);
  });
});

describe('loadBookReviewSources', () => {
  it('scarica i capitoli pronti dei libri da studiare e salta gli altri', async () => {
    const memory = new Map<string, string>();
    const store = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memory.set(key, value);
      },
      removeItem: (key: string) => {
        memory.delete(key);
      },
    };
    const readBookId = '80000000-0000-4000-8000-0000000000bb';
    const fetchFn = vi.fn((url: string) => {
      if (url === `/api/books/${FIXTURE_BOOK_ID}`) return json({ book: fixtureBook });
      if (url === `/api/books/${readBookId}`) {
        return json({ book: { ...fixtureBook, id: readBookId, mode: 'read' } });
      }
      const match = /chapters\/(\d+)$/.exec(url);
      if (match) return json({ chapter: fixtureChapter(Number(match[1])) });
      return json({ error: { code: 'NOT_FOUND', message: 'No' } }, 404);
    });
    const sources = await loadBookReviewSources(
      [FIXTURE_BOOK_ID, readBookId, '80000000-0000-4000-8000-0000000000cc'],
      fetchFn,
      store,
    );
    expect(sources).toHaveLength(1);
    expect(sources[0]?.chapters.map((chapter) => chapter.position)).toEqual([0, 1]);
    // La seconda volta i capitoli vengono dalla copia sul dispositivo.
    fetchFn.mockClear();
    await loadBookReviewSources([FIXTURE_BOOK_ID], fetchFn, store);
    expect(fetchFn.mock.calls.map(([url]) => url)).toEqual([`/api/books/${FIXTURE_BOOK_ID}`]);
  });
});
