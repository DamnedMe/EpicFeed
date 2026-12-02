import { describe, expect, it } from 'vitest';
import { fixture } from '../../../e2e/harness/fixture';
import type { CourseSources } from './courses';
import { courseBadge, courseSummaries } from './courses';
import type { StudySubjectSummary } from './feed-client';
import { buildEntries, EMPTY_PROGRESS } from './model';

const OTHER = '00000000-0000-4000-8000-000000000999';
const subjects: StudySubjectSummary[] = [
  {
    subjectId: fixture.subjectId,
    title: fixture.title,
    editionLabel: '2024/25',
    lessons: 2,
    lessonsWithFeed: 1,
  },
  { subjectId: OTHER, title: 'Python', editionLabel: '2025/26', lessons: 4, lessonsWithFeed: 0 },
];
const nothing: CourseSources = {
  feed: () => null,
  position: () => null,
  progress: () => EMPTY_PROGRESS,
};

describe('courseBadge', () => {
  it('usa le iniziali delle parole importanti', () => {
    expect(courseBadge('Data Structures and Algorithms')).toBe('DSA');
    expect(courseBadge('Web Development')).toBe('WD');
  });

  it('usa le prime lettere di una parola sola', () => {
    expect(courseBadge('Python')).toBe('PYT');
    expect(courseBadge('  ')).toBe('?');
  });
});

describe('courseSummaries', () => {
  it('segna il corso nel feed e quelli senza lezioni generate', () => {
    const [dsa, python] = courseSummaries(subjects, fixture, nothing);
    expect(dsa).toMatchObject({ current: true, ready: true, badge: 'DSA', seen: 0, resume: null });
    expect(python).toMatchObject({ current: false, ready: false, seen: null, resume: null });
  });

  it('calcola quanto si è visto e da dove si riprende', () => {
    const entries = buildEntries(fixture);
    const at = entries[1];
    if (!at) throw new Error('fixture troppo corta');
    const [dsa] = courseSummaries(subjects, fixture, {
      ...nothing,
      position: () => at.key,
      progress: () => ({ furthest: at.key, lessons: {} }),
    });
    expect(dsa?.seen).toBeCloseTo(2 / entries.length);
    expect(dsa?.resume).toEqual({
      lessonTitle: at.lessonTitle,
      position: 2,
      total: entries.filter((entry) => entry.lessonId === at.lessonId).length,
    });
  });

  it('senza elenco dal server mostra almeno il corso nel feed', () => {
    const list = courseSummaries([], fixture, nothing);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      subjectId: fixture.subjectId,
      editionLabel: '',
      current: true,
    });
  });
});
