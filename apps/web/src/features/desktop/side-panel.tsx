'use client';

import type { ReactNode } from 'react';
import { Icon } from '../feed/icons';

/**
 * Pannello a sinistra della modalità desktop (M9), richiudibile: aperto
 * mostra il contenuto, chiuso resta una striscia con il solo pulsante. Lo
 * usano il feed (lezione) e il lettore dei libri (libro e capitoli).
 *
 * @param props.label - Nome del pannello, per i lettori di schermo.
 * @param props.open - `true` se il pannello è aperto.
 * @param props.onToggle - Apre o chiude il pannello (anche il tasto `[`).
 */
export function SidePanel({
  label,
  open,
  onToggle,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const name = label.toLowerCase();
  return (
    <aside className="ef-desk-side" data-open={open} aria-label={label}>
      <button
        type="button"
        className="ef-desk-toggle"
        aria-expanded={open}
        aria-controls="ef-side-panel"
        title={open ? 'Chiudi il pannello ( [ )' : 'Apri il pannello ( [ )'}
        onClick={onToggle}
      >
        <Icon name="panel" />
        <span className="sr-only">
          {open ? 'Chiudi' : 'Apri'} il pannello{' '}
          {name === 'lezione' ? 'della lezione' : `del ${name}`}
        </span>
      </button>
      {open ? (
        <div id="ef-side-panel" className="ef-desk-side-body">
          {children}
        </div>
      ) : null}
    </aside>
  );
}
