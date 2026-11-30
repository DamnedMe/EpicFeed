'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Icon } from '../feed/icons';
import { Sheet } from '../feed/sheets';
import type { BookPassage } from './reader-model';
import { splitContext } from './reader-model';

/*
 * Pezzi di interfaccia del lettore dei libri (estratti da `book-reader.tsx`):
 * schermata di testo con i pulsanti, foglio e testo della *Pagina*, nota senza
 * chiave API.
 */

/** Schermata di testo del lettore, con la colonna di pulsanti a destra. */
export function ReaderPage({
  kicker,
  rail,
  children,
}: {
  kicker: string;
  rail?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="ef-reader-page">
      <div className="ef-reader-text">
        <p className="ef-kicker">{kicker}</p>
        {children}
      </div>
      {rail ? <div className="ef-reader-rail">{rail}</div> : null}
    </div>
  );
}

/** Pulsante della colonna a destra (Salva, Chiedi, Pagina, Studia). */
export function RailButton({
  icon,
  label,
  pressed,
  onClick,
}: {
  icon: 'bookmark' | 'ask' | 'read' | 'study';
  label: string;
  pressed?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className="ef-reader-action" aria-pressed={pressed} onClick={onClick}>
      <span className="ef-reader-icon">
        <Icon name={icon} />
      </span>
      <span>{label}</span>
    </button>
  );
}

/**
 * Pannello *Pagina* (ADR 0022, scelta 4): capitolo, pagina e paragrafo
 * intero salvato con il feed, con la citazione evidenziata.
 */
export function PageSheet({
  chapterTitle,
  page,
  passage,
  language,
  onClose,
}: {
  chapterTitle: string;
  page: number | null;
  passage: BookPassage;
  language: string;
  onClose: () => void;
}) {
  return (
    <Sheet title="Pagina" subtitle={pageCaption(chapterTitle, page)} onClose={onClose}>
      <PageText passage={passage} language={language} />
    </Sheet>
  );
}

export function pageCaption(chapterTitle: string, page: number | null): string {
  return page === null ? chapterTitle : `${chapterTitle} · p. ${String(page)}`;
}

/**
 * Paragrafo intero del passaggio con la citazione evidenziata.
 *
 * @param props.caption - Capitolo e pagina sopra il testo (il foglio li ha già nel titolo).
 */
export function PageText({
  caption,
  passage,
  language,
}: {
  caption?: string;
  passage: BookPassage;
  language: string;
}) {
  const parts = splitContext(passage.context, passage.quote);
  return (
    <>
      {caption ? <p className="ef-desk-mute">{caption}</p> : null}
      <p className="ef-reader-context" lang={language}>
        {parts.before}
        {parts.match ? <mark>{parts.match}</mark> : null}
        {parts.after}
      </p>
    </>
  );
}

/** Senza chiave API: per i libri non c'è la coda di Claude Desktop. */
export function NoKeyNote() {
  return (
    <p className="ef-ask-note">
      Per chiedere su un libro serve la tua chiave API: aggiungila in{' '}
      <Link href="/profile" className="ef-link">
        Io › Assistente
      </Link>
      . Le domande in coda per Claude Desktop valgono solo per le lezioni.
    </p>
  );
}
