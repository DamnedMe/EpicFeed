import type { StudySubjectSummary } from './feed-client';
import type { FeedProgress, SubjectFeed } from './model';
import { buildEntries, indexOfKey } from './model';

/**
 * Corsi tra cui scegliere nel feed. Nel codice un corso del portale è una
 * *materia* (`subject`): il feed, il punto di ripresa e l'avanzamento sono già
 * tenuti per materia, qui si prepara solo l'elenco da mostrare.
 */

/** Punto da cui riprende un corso: lezione e posizione nella lezione. */
export interface CourseResume {
  readonly lessonTitle: string;
  /** Posizione nella lezione, da 1. */
  readonly position: number;
  readonly total: number;
}

/** Corso nel foglio *Cosa studi oggi?*. */
export interface CourseSummary {
  readonly subjectId: string;
  readonly title: string;
  /** Edizione (per esempio `2024/25`), vuota se non nota. */
  readonly editionLabel: string;
  /** Sigla per il pulsante nella barra (per esempio `DSA`). */
  readonly badge: string;
  readonly lessons: number;
  readonly lessonsWithFeed: number;
  /** `true` se è il corso nel feed. */
  readonly current: boolean;
  /** `true` se ha almeno una lezione generata. */
  readonly ready: boolean;
  /** Parte del feed già vista, da 0 a 1; `null` se il corso non è su questo dispositivo. */
  readonly seen: number | null;
  /** Dove si riprende; `null` se mai aperto o non su questo dispositivo. */
  readonly resume: CourseResume | null;
}

/** Fonti dei dati sul dispositivo, sostituibili nei test. */
export interface CourseSources {
  /** Copia del feed del corso, se c'è. */
  readonly feed: (subjectId: string) => SubjectFeed | null;
  /** Chiave dell'ultimo elemento visto (`position`). */
  readonly position: (subjectId: string) => string | null;
  /** Avanzamento del corso (`progress`). */
  readonly progress: (subjectId: string) => FeedProgress;
}

/** Parole che non entrano nella sigla. */
const MINOR_WORDS = new Set([
  'and',
  'of',
  'the',
  'for',
  'to',
  'in',
  'e',
  'di',
  'del',
  'della',
  'per',
]);

/**
 * Sigla del corso: le iniziali delle parole importanti (al massimo 4), o le
 * prime tre lettere se il titolo ha una parola sola.
 *
 * @param title - Titolo del corso.
 * @returns La sigla in maiuscolo, per esempio `DSA` per *Data Structures and Algorithms*.
 */
export function courseBadge(title: string): string {
  const words = title
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0 && !MINOR_WORDS.has(word.toLowerCase()));
  if (words.length === 0) return '?';
  if (words.length === 1) return (words[0] ?? '').slice(0, 3).toUpperCase();
  return words
    .slice(0, 4)
    .map((word) => word.charAt(0))
    .join('')
    .toUpperCase();
}

/**
 * Avanzamento e punto di ripresa di un corso dalla sua copia sul dispositivo.
 *
 * @param feed - Copia del corso.
 * @param position - Ultimo elemento visto.
 * @param progress - Avanzamento salvato.
 * @returns Parte vista e punto di ripresa.
 */
function progressOf(
  feed: SubjectFeed,
  position: string | null,
  progress: FeedProgress,
): Pick<CourseSummary, 'seen' | 'resume'> {
  const entries = buildEntries(feed);
  if (entries.length === 0) return { seen: null, resume: null };
  const furthest = indexOfKey(entries, progress.furthest);
  const seen = furthest === null ? 0 : (furthest + 1) / entries.length;
  const at = indexOfKey(entries, position);
  const entry = at === null ? undefined : entries[at];
  if (!entry) return { seen, resume: null };
  const inLesson = entries.filter((item) => item.lessonId === entry.lessonId);
  return {
    seen,
    resume: {
      lessonTitle: entry.lessonTitle,
      position: inLesson.indexOf(entry) + 1,
      total: inLesson.length,
    },
  };
}

/**
 * Elenco dei corsi per il foglio *Cosa studi oggi?*: quelli del server, nel
 * loro ordine, con avanzamento e ripresa letti dal dispositivo. Senza elenco
 * dal server (offline, o prima della risposta) c'è almeno il corso nel feed.
 *
 * @param subjects - Materie importate, dal server.
 * @param current - Corso nel feed.
 * @param sources - Dati sul dispositivo.
 * @returns I corsi.
 */
export function courseSummaries(
  subjects: readonly StudySubjectSummary[],
  current: SubjectFeed,
  sources: CourseSources,
): CourseSummary[] {
  const list: readonly StudySubjectSummary[] = subjects.some(
    (subject) => subject.subjectId === current.subjectId,
  )
    ? subjects
    : [
        {
          subjectId: current.subjectId,
          title: current.title,
          editionLabel: '',
          lessons: current.chapters.reduce((sum, chapter) => sum + chapter.lessons.length, 0),
          lessonsWithFeed: current.chapters.reduce(
            (sum, chapter) => sum + chapter.lessons.filter((lesson) => lesson.feed).length,
            0,
          ),
        },
        ...subjects,
      ];
  return list.map((subject) => {
    const isCurrent = subject.subjectId === current.subjectId;
    const feed = isCurrent ? current : sources.feed(subject.subjectId);
    const stats = feed
      ? progressOf(feed, sources.position(subject.subjectId), sources.progress(subject.subjectId))
      : { seen: null, resume: null };
    return {
      subjectId: subject.subjectId,
      title: subject.title,
      editionLabel: subject.editionLabel,
      badge: courseBadge(subject.title),
      lessons: subject.lessons,
      lessonsWithFeed: subject.lessonsWithFeed,
      current: isCurrent,
      ready: subject.lessonsWithFeed > 0,
      ...stats,
    };
  });
}
