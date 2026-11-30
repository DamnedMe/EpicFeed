import type { StudyLanguage } from '@epicfeed/feed';
import type { FeedEntry, PartLink, SubjectFeed } from '../feed/model';

/**
 * Contenuto del pannello della lezione in desktop (M9): la lezione della
 * scheda visibile, dove si è arrivati e i concetti, con quelli toccati dalla
 * scheda in evidenza. Funzione pura, provata senza DOM.
 */

/** Concetto della lezione nel pannello. */
export interface OverviewConcept {
  readonly key: string;
  readonly name: string;
  /** `true` se la scheda o la domanda visibile lo tocca. */
  readonly current: boolean;
}

/** Riepilogo della lezione visibile. */
export interface LessonOverview {
  readonly chapterTitle: string;
  readonly lessonTitle: string;
  /** Dove guardare sul portale: il video al minuto della scheda, altrimenti la lezione. */
  readonly portalUrl: string;
  /** Posizione della scheda nella lezione, contata da 1. */
  readonly position: number;
  /** Schede e domande della lezione. */
  readonly total: number;
  readonly concepts: readonly OverviewConcept[];
  readonly parts: readonly PartLink[];
}

/**
 * Riepilogo della lezione dell'elemento visibile.
 *
 * @param feed - Materia.
 * @param entries - Elementi del feed in ordine.
 * @param current - Indice dell'elemento visibile.
 * @param language - Lingua di studio, per i nomi dei concetti.
 * @returns Il riepilogo, oppure `null` se non c'è un elemento visibile.
 */
export function lessonOverview(
  feed: SubjectFeed,
  entries: readonly FeedEntry[],
  current: number,
  language: StudyLanguage,
): LessonOverview | null {
  const entry = entries[current];
  if (!entry) return null;
  const lesson = feed.chapters
    .flatMap((chapter) => chapter.lessons)
    .find((item) => item.lessonId === entry.lessonId);
  const inLesson = entries.filter((item) => item.lessonId === entry.lessonId);
  const touched = new Set(entry.type === 'card' ? entry.card.conceptKeys : [entry.quiz.conceptKey]);
  const portalUrl =
    entry.type === 'card' && entry.video ? entry.video.portalUrl : entry.lessonPortalUrl;
  return {
    chapterTitle: entry.chapterTitle,
    lessonTitle: entry.lessonTitle,
    portalUrl,
    position: inLesson.findIndex((item) => item.key === entry.key) + 1,
    total: inLesson.length,
    concepts: (lesson?.feed?.concepts ?? []).map((concept) => ({
      key: concept.key,
      name: concept.name[language],
      current: touched.has(concept.key),
    })),
    parts: (lesson?.parts ?? []).map((part) => ({
      title: part.title,
      kind: part.kind,
      portalUrl: part.portalUrl,
    })),
  };
}
