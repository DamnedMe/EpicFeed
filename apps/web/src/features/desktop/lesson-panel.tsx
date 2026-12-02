'use client';

import { Icon } from '../feed/icons';
import { SidePanel } from './side-panel';
import type { LessonOverview } from './lesson-overview';

const PART_KINDS: Record<LessonOverview['parts'][number]['kind'], string> = {
  video: 'Video',
  reading: 'Lettura',
  slides: 'Slide',
};

/**
 * Pannello della lezione a sinistra, in desktop (M9): in cima il corso (apre
 * *Cosa studi oggi?*), poi la lezione della scheda
 * visibile con il link al portale, avanzamento, concetti (quelli della scheda
 * in evidenza) e parti. Si chiude in una striscia sottile con il pulsante o
 * con il tasto `[`.
 *
 * @param props.course - Sigla e titolo del corso nel feed.
 * @param props.onCourses - Apre la scelta del corso.
 * @param props.overview - Riepilogo della lezione visibile.
 * @param props.open - `true` se il pannello è aperto.
 * @param props.onToggle - Apre o chiude il pannello.
 * @param props.onChapters - Apre l'indice dei capitoli.
 */
export function LessonPanel({
  course,
  onCourses,
  overview,
  open,
  onToggle,
  onChapters,
}: {
  course: { readonly badge: string; readonly title: string };
  onCourses: () => void;
  overview: LessonOverview | null;
  open: boolean;
  onToggle: () => void;
  onChapters: () => void;
}) {
  return (
    <SidePanel label="Lezione" open={open} onToggle={onToggle}>
      <section>
        <h2 className="ef-desk-label">Corso</h2>
        <button
          type="button"
          className="ef-desk-course"
          onClick={onCourses}
          aria-label={`Corso ${course.title}: scegli il corso`}
        >
          <span className="ef-course-badge" aria-hidden="true">
            {course.badge}
          </span>
          <span>{course.title}</span>
          <Icon name="chevron" />
        </button>
      </section>
      {overview ? (
        <>
          <section>
            <h2 className="ef-desk-label">Lezione</h2>
            <p className="ef-desk-title">{overview.lessonTitle}</p>
            <p className="ef-desk-mute">{overview.chapterTitle}</p>
            <a
              className="ef-desk-link"
              href={overview.portalUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Guarda sul portale
              <Icon name="external" />
            </a>
          </section>
          <section>
            <h2 className="ef-desk-label">Avanzamento</h2>
            <p className="ef-desk-row">
              <span>
                Scheda {overview.position} di {overview.total}
              </span>
              <button type="button" className="ef-desk-text-button" onClick={onChapters}>
                Capitoli
              </button>
            </p>
            <progress
              className="ef-desk-progress"
              max={overview.total}
              value={overview.position}
              aria-label="Avanzamento nella lezione"
            />
          </section>
          {overview.concepts.length > 0 ? (
            <section>
              <h2 className="ef-desk-label">Concetti</h2>
              <ul className="ef-desk-concepts">
                {overview.concepts.map((concept) => (
                  <li key={concept.key} data-current={concept.current}>
                    {concept.name}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {overview.parts.length > 0 ? (
            <section>
              <h2 className="ef-desk-label">Parti sul portale</h2>
              <ul className="ef-desk-parts">
                {overview.parts.map((part) => (
                  <li key={part.portalUrl}>
                    <a href={part.portalUrl} target="_blank" rel="noopener noreferrer">
                      <small>{PART_KINDS[part.kind]}</small>
                      {part.title}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}
    </SidePanel>
  );
}
