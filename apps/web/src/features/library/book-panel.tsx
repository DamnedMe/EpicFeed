'use client';

import type { BookDetail } from '@epicfeed/library';
import Link from 'next/link';
import { useLocalValue } from '../feed/local-state';
import { SidePanel } from '../desktop/side-panel';
import { readingPositions } from './reading-state';

/**
 * Pannello a sinistra del lettore in modalità desktop (M9): il libro e i
 * capitoli, con quello aperto in evidenza e quelli letti segnati. Un clic su
 * un capitolo pronto lo apre.
 *
 * @param props.book - Libro con i capitoli.
 * @param props.position - Capitolo aperto.
 * @param props.open - `true` se il pannello è aperto.
 * @param props.onToggle - Apre o chiude il pannello.
 * @param props.onOpenChapter - Apre un capitolo.
 */
export function BookPanel({
  book,
  position,
  open,
  onToggle,
  onOpenChapter,
}: {
  book: BookDetail;
  position: number;
  open: boolean;
  onToggle: () => void;
  onOpenChapter: (position: number) => void;
}) {
  const positions = useLocalValue(readingPositions);
  const done = new Set(positions[book.id]?.done ?? []);
  const chapters = book.chapters.filter((chapter) => chapter.included);
  return (
    <SidePanel label="Libro" open={open} onToggle={onToggle}>
      <section>
        <h2 className="ef-desk-label">Libro</h2>
        <p className="ef-desk-title">{book.title}</p>
        {book.author ? <p className="ef-desk-mute">{book.author}</p> : null}
        <Link className="ef-desk-link" href={`/library/${book.id}`}>
          Scheda del libro
        </Link>
      </section>
      <section>
        <h2 className="ef-desk-label">Capitoli</h2>
        <ol className="ef-desk-chapters">
          {chapters.map((chapter) => {
            const ready = chapter.status === 'ready';
            return (
              <li key={chapter.position}>
                <button
                  type="button"
                  disabled={!ready}
                  aria-current={chapter.position === position ? 'true' : undefined}
                  onClick={() => {
                    onOpenChapter(chapter.position);
                  }}
                >
                  <span>{chapter.title}</span>
                  <small>
                    {done.has(chapter.position) ? 'letto' : ready ? '' : 'da preparare'}
                  </small>
                </button>
              </li>
            );
          })}
        </ol>
      </section>
    </SidePanel>
  );
}
