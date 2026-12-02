'use client';

import Link from 'next/link';
import type { CourseSummary } from './courses';
import { Sheet } from './sheets';

/**
 * Riga di stato di un corso: lezioni pronte e, se c'è, l'edizione.
 *
 * @param course - Corso.
 * @returns Il testo.
 */
function courseMeta(course: CourseSummary): string {
  const lessons = `${course.lessonsWithFeed}/${course.lessons} lezioni pronte`;
  return course.editionLabel ? `${course.editionLabel} · ${lessons}` : lessons;
}

/**
 * Riga sotto il corso: perché non si può scegliere, oppure quanto se n'è
 * visto (seguita dal punto di ripresa, se c'è).
 *
 * @param course - Corso.
 * @param available - `true` se si può scegliere.
 * @param seen - Percentuale vista, `null` se il corso non è sul dispositivo.
 * @returns Il testo.
 */
function courseLine(course: CourseSummary, available: boolean, seen: number | null): string {
  if (!course.ready) return 'Nessuna lezione generata: generale con Claude Desktop';
  if (!available) return 'Non scaricato su questo dispositivo: serve la connessione';
  if (seen === null) return 'Si scarica quando lo apri';
  if (course.resume) return `${seen}% visto · Riprendi da `;
  return seen > 0 ? `${seen}% visto` : 'Da iniziare';
}

/**
 * Foglio *Cosa studi oggi?*: i corsi importati, con quanto se n'è visto e
 * il punto da cui riprendere. Toccando un corso il feed passa a quel corso,
 * dal punto in cui lo si era lasciato. Un corso senza lezioni generate non si
 * può scegliere; offline si possono scegliere solo i corsi già sul dispositivo.
 *
 * @param props.courses - Corsi, da {@link courseSummaries}.
 * @param props.offline - `true` se il server non è raggiungibile.
 * @param props.anchored - In desktop: si apre sotto il pannello della lezione.
 * @param props.onChoose - Passa al corso scelto.
 * @param props.onClose - Chiude il foglio.
 */
export function CourseSheet({
  courses,
  offline,
  anchored,
  onChoose,
  onClose,
}: {
  courses: readonly CourseSummary[];
  offline: boolean;
  anchored: boolean;
  onChoose: (subjectId: string) => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      title="Cosa studi oggi?"
      subtitle="Ogni corso riprende da dove l’hai lasciato"
      anchored={anchored}
      onClose={onClose}
    >
      <ul className="ef-courses">
        {courses.map((course) => {
          // Offline si apre solo un corso già scaricato (ha un avanzamento calcolato).
          const available = course.ready && (!offline || course.seen !== null);
          const seen = course.seen === null ? null : Math.round(course.seen * 100);
          return (
            <li key={course.subjectId}>
              <button
                type="button"
                className="ef-course"
                aria-current={course.current ? 'true' : undefined}
                disabled={!available}
                onClick={() => {
                  if (course.current) onClose();
                  else onChoose(course.subjectId);
                }}
              >
                <span className="ef-course-top">
                  <span className="ef-course-badge" aria-hidden="true">
                    {course.badge}
                  </span>
                  <span className="ef-course-name">
                    <b>{course.title}</b>
                    <small>{courseMeta(course)}</small>
                  </span>
                  {course.current ? <span className="ef-course-tag">in studio</span> : null}
                </span>
                {seen !== null && course.ready ? (
                  <progress
                    className="ef-course-bar"
                    max={100}
                    value={seen}
                    aria-label={`${seen}% visto`}
                  />
                ) : null}
                <span className="ef-course-line">
                  {courseLine(course, available, seen)}
                  {available && course.resume ? (
                    <em>
                      {course.resume.lessonTitle} · {course.resume.position}/{course.resume.total}
                    </em>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <Link className="ef-course-add" href="/extension">
        + Importa un altro corso dal portale
      </Link>
    </Sheet>
  );
}
