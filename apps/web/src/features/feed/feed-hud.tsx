import type { StudyLanguage } from '@epicfeed/feed';
import type { RefObject } from 'react';
import { Icon } from './icons';

/**
 * Barra in alto del feed: corso (apre *Cosa studi oggi?*), lezione (apre
 * l'indice), punti e serie della sessione, anello della sessione e lingua della
 * scheda. La serie compare da 2 risposte giuste di fila, per lasciare spazio
 * al corso.
 *
 * @param props.course - Sigla e titolo del corso, `null` per non mostrarlo (desktop
 * con il pannello della lezione aperto, che ha già il corso).
 * @param props.title - Lezione della scheda visibile.
 * @param props.label - Capitolo e lezione, per i lettori di schermo.
 * @param props.showPoints - Mostra punti e serie (da Io).
 * @param props.points - Punti della sessione.
 * @param props.streak - Risposte giuste di fila.
 * @param props.minutes - Minuti di sessione trascorsi.
 * @param props.ringRef - Anello: il client ne aggiorna l'avanzamento (`--ef-ring`).
 * @param props.language - Lingua della scheda visibile.
 * @param props.onCourses - Apre la scelta del corso.
 * @param props.onChapters - Apre l'indice dei capitoli.
 * @param props.onLanguage - Cambia la lingua della scheda.
 */
export function FeedHud({
  course,
  title,
  label,
  showPoints,
  points,
  streak,
  minutes,
  ringRef,
  language,
  onCourses,
  onChapters,
  onLanguage,
}: {
  course: { readonly badge: string; readonly title: string } | null;
  title: string;
  label: string;
  showPoints: boolean;
  points: number;
  streak: number;
  minutes: number;
  ringRef: RefObject<HTMLDivElement | null>;
  language: StudyLanguage;
  onCourses: () => void;
  onChapters: () => void;
  onLanguage: () => void;
}) {
  return (
    <header className="ef-hud">
      {course ? (
        <button
          type="button"
          className="ef-course-button"
          onClick={onCourses}
          aria-label={`Corso ${course.title}: scegli il corso`}
        >
          <span>{course.badge}</span>
          <Icon name="chevron" />
        </button>
      ) : null}
      <button
        type="button"
        className="ef-chip"
        onClick={onChapters}
        aria-label={`${label}: scegli capitolo o lezione`}
      >
        <span>{title}</span>
        <Icon name="chevron" />
      </button>
      {showPoints ? (
        <>
          <span className="ef-stat" aria-label={`${points} punti`}>
            <Icon name="bolt" />
            <span key={points} className={points > 0 ? 'ef-pop' : ''}>
              {points}
            </span>
          </span>
          {streak >= 2 ? (
            <span className="ef-stat hot" aria-label={`Serie di ${streak}`}>
              <Icon name="flame" />
              {streak}
            </span>
          ) : null}
        </>
      ) : null}
      <div ref={ringRef} className="ef-ring" aria-label={`${minutes} minuti su 5`} role="img">
        <svg viewBox="0 0 30 30" aria-hidden="true">
          <circle className="bg" cx="15" cy="15" r="13" />
          <circle className="fg" cx="15" cy="15" r="13" />
        </svg>
        <span aria-hidden="true">{Math.min(5, minutes)}′</span>
      </div>
      <button
        type="button"
        className="ef-lang"
        onClick={onLanguage}
        aria-label={`${language.toUpperCase()}: cambia lingua della scheda`}
      >
        {language.toUpperCase()}
      </button>
    </header>
  );
}
