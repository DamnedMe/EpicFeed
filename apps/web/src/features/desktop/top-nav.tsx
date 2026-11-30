import Link from 'next/link';
import type { ReactNode } from 'react';

/** Sezioni della barra in alto, nell'ordine della barra in basso del telefono più *Lezioni*. */
const SECTIONS = [
  { id: 'feed', href: '/', label: 'Feed' },
  { id: 'lessons', href: '/lessons', label: 'Lezioni' },
  { id: 'review', href: '/review', label: 'Ripasso' },
  { id: 'library', href: '/library', label: 'Libri' },
  { id: 'profile', href: '/profile', label: 'Io' },
] as const;

export type TopNavSection = (typeof SECTIONS)[number]['id'];

/**
 * Barra in alto della modalità desktop (M9): prende il posto della barra in
 * basso del telefono, con i nomi delle sezioni visibili.
 *
 * @param props.active - Sezione aperta.
 * @param props.end - Contenuto a destra (es. il pulsante dei tasti).
 */
export function TopNav({ active, end }: { active?: TopNavSection; end?: ReactNode }) {
  return (
    <header className="ef-desk-top">
      <Link href="/" className="ef-desk-logo">
        Epic<span>Feed</span>
      </Link>
      <nav aria-label="Sezioni" className="ef-desk-nav">
        {SECTIONS.map((section) => (
          <Link
            key={section.id}
            href={section.href}
            className={active === section.id ? 'on' : ''}
            aria-current={active === section.id ? 'page' : undefined}
          >
            {section.label}
          </Link>
        ))}
      </nav>
      {end ? <div className="ef-desk-end">{end}</div> : null}
    </header>
  );
}
