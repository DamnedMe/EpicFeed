import Link from 'next/link';
import type { ReactNode } from 'react';

/** Data dell'ultima versione di termini e informativa. */
export const LEGAL_UPDATED = '30 novembre 2026';

/** Contatto del titolare per richieste su account e dati. */
export const LEGAL_CONTACT = 'damiantateo@gmail.com';

/**
 * Cornice delle pagine pubbliche *Termini d'uso* e *Privacy* (M8): leggibili
 * anche senza accesso, con i link all'altra pagina e all'accesso.
 *
 * @param props.title - Titolo della pagina.
 * @param props.other - Collegamento all'altra pagina.
 */
export function LegalPage({
  title,
  other,
  children,
}: {
  title: string;
  other: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <main className="ef-legal mx-auto flex min-h-dvh max-w-2xl flex-col gap-5 px-4 py-8">
      <Link href="/" className="font-display text-lg font-bold tracking-tight">
        Epic<span className="text-accent-text">Feed</span>
      </Link>
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl font-bold tracking-tight">{title}</h1>
        <p className="font-mono text-xs text-muted">Aggiornati il {LEGAL_UPDATED}</p>
      </header>
      {children}
      <nav className="flex gap-4 border-t border-border pt-4 text-sm">
        <Link href={other.href} className="text-accent-text underline underline-offset-4">
          {other.label}
        </Link>
        <Link href="/login" className="text-muted underline underline-offset-4">
          Accedi
        </Link>
      </nav>
    </main>
  );
}
