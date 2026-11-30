import { describe, expect, it } from 'vitest';
import { fixture } from '../../../e2e/harness/fixture';
import { buildEntries } from '../feed/model';
import { feedKeyAction } from '../feed/keys';
import { isDesktopLayout, isLessonPanelOpen } from './layout';
import { lessonOverview } from './lesson-overview';

const entries = buildEntries(fixture);
const card = entries.find((entry) => entry.type === 'card');
const choice = entries.find(
  (entry) => entry.type === 'quiz' && entry.quiz.kind === 'multiple_choice',
);
const trueFalse = entries.find(
  (entry) => entry.type === 'quiz' && entry.quiz.kind === 'true_false',
);
if (!card || !choice || !trueFalse) throw new Error('fixture senza schede o domande');

describe('isDesktopLayout', () => {
  it('segue lo schermo in automatico e la scelta forzata altrimenti', () => {
    expect(isDesktopLayout('auto', true)).toBe(true);
    expect(isDesktopLayout('auto', false)).toBe(false);
    expect(isDesktopLayout('phone', true)).toBe(false);
    expect(isDesktopLayout('desktop', false)).toBe(true);
  });
});

describe('isLessonPanelOpen', () => {
  it('rispetta la scelta a mano, altrimenti si apre solo se la finestra è larga', () => {
    expect(isLessonPanelOpen(null, true)).toBe(true);
    expect(isLessonPanelOpen(null, false)).toBe(false);
    expect(isLessonPanelOpen(false, true)).toBe(false);
    expect(isLessonPanelOpen(true, false)).toBe(true);
  });
});

describe('feedKeyAction', () => {
  it('scorre, avanza a battute e salva le schede', () => {
    expect(feedKeyAction('ArrowDown', card, false, false)).toEqual({ type: 'scroll', step: 1 });
    expect(feedKeyAction('k', card, false, false)).toEqual({ type: 'scroll', step: -1 });
    expect(feedKeyAction(' ', card, false, false)).toEqual({ type: 'beat', step: 1 });
    expect(feedKeyAction('ArrowLeft', card, false, false)).toEqual({ type: 'beat', step: -1 });
    expect(feedKeyAction('S', card, false, false)).toEqual({ type: 'save' });
    expect(feedKeyAction('s', choice, false, false)).toBeNull();
  });

  it('risponde con i numeri e con le frecce del vero/falso finché non c’è risposta', () => {
    expect(feedKeyAction('2', choice, false, false)).toEqual({ type: 'answer', answer: 1 });
    expect(feedKeyAction('9', choice, false, false)).toBeNull();
    expect(feedKeyAction('2', choice, true, false)).toBeNull();
    expect(feedKeyAction('ArrowRight', trueFalse, false, false)).toEqual({
      type: 'answer',
      answer: true,
    });
    expect(feedKeyAction('ArrowLeft', trueFalse, false, false)).toEqual({
      type: 'answer',
      answer: false,
    });
    expect(feedKeyAction('ArrowRight', trueFalse, true, false)).toEqual({ type: 'beat', step: 1 });
  });

  it('apre il pannello solo in desktop', () => {
    expect(feedKeyAction('[', card, false, true)).toEqual({ type: 'panel' });
    expect(feedKeyAction('[', card, false, false)).toBeNull();
    expect(feedKeyAction('c', card, false, false)).toEqual({ type: 'ask' });
    expect(feedKeyAction('?', card, false, false)).toEqual({ type: 'help' });
    expect(feedKeyAction('x', card, false, true)).toBeNull();
  });
});

describe('lessonOverview', () => {
  it('riassume la lezione della scheda visibile', () => {
    const index = entries.indexOf(card);
    const overview = lessonOverview(fixture, entries, index, 'it');
    const lesson = fixture.chapters[0]?.lessons[0];
    expect(overview).toMatchObject({
      lessonTitle: lesson?.title,
      position: index + 1,
      total: entries.filter((entry) => entry.lessonId === card.lessonId).length,
    });
    // Il link porta al video al minuto della scheda.
    expect(overview?.portalUrl).toBe(card.video?.portalUrl);
    expect(overview?.parts).toHaveLength(lesson?.parts.length ?? 0);
    const touched = overview?.concepts.filter((concept) => concept.current).map((c) => c.key);
    expect(touched).toEqual([...card.card.conceptKeys]);
  });

  it('non riassume niente senza scheda visibile', () => {
    expect(lessonOverview(fixture, entries, entries.length, 'it')).toBeNull();
  });
});
