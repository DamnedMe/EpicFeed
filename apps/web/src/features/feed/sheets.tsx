'use client';

import type { StudyLanguage } from '@epicfeed/feed';
import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './icons';
import type { ChapterIndex, FeedEntry } from './model';
import { formatMinute } from './model';

/**
 * Foglio dal basso: si chiude toccando fuori, con Esc o con il pulsante.
 * Il fuoco entra nel foglio all'apertura, per tastiera e lettori di schermo.
 */
export function Sheet({
  title,
  subtitle,
  anchored = false,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  /** In desktop si apre in alto a sinistra, sotto il pannello della lezione. */
  anchored?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  return (
    <div className={anchored ? 'ef-scrim ef-scrim-anchored' : 'ef-scrim'} onClick={onClose}>
      <div
        ref={ref}
        className="ef-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(event) => {
          event.stopPropagation();
        }}
      >
        <div className="grab" />
        <h2>{title}</h2>
        {subtitle ? <p className="sub">{subtitle}</p> : null}
        {children}
        <button type="button" className="ef-action" onClick={onClose}>
          <Icon name="close" />
          Chiudi
        </button>
      </div>
    </div>
  );
}

const ORIGIN_LABEL = {
  summary: 'Riassunto del video',
  reading: 'Lettura',
  slides: 'Slide',
} as const;

/**
 * Foglio delle azioni (tieni premuto): Salva, Ascolta, lingua, Guarda sul
 * portale, Fonte, Segnala errore (M5), Chiedi a Claude (M6) e i gesti.
 */
export function ActionSheet(props: {
  entry: FeedEntry;
  language: StudyLanguage;
  saved: boolean;
  speaking: boolean;
  onSave: () => void;
  onListen: () => void;
  onLanguage: () => void;
  onGestures: () => void;
  onReport: () => void;
  onAsk: () => void;
  onClose: () => void;
}) {
  const { entry, language } = props;
  const isCard = entry.type === 'card';
  const title = isCard ? entry.card.title[language] : entry.quiz.question[language];
  const portal = isCard && entry.video ? entry.video : null;
  return (
    <Sheet
      title={title}
      subtitle={`${entry.chapterTitle} · ${entry.lessonTitle}`}
      onClose={props.onClose}
    >
      {isCard ? (
        <>
          <button
            type="button"
            className={`ef-action ${props.saved ? 'on' : ''}`}
            onClick={props.onSave}
          >
            <Icon name="bookmark" />
            <span>
              {props.saved ? 'Rimuovi dai salvati' : 'Salva'}
              <small>Anche con un doppio tocco sulla scheda</small>
            </span>
          </button>
          <button type="button" className="ef-action" onClick={props.onListen}>
            <Icon name={props.speaking ? 'stop' : 'listen'} />
            <span>
              {props.speaking ? 'Ferma la lettura' : 'Ascolta'}
              <small>Lettura ad alta voce con la voce del dispositivo</small>
            </span>
          </button>
        </>
      ) : null}
      <button type="button" className="ef-action" onClick={props.onLanguage}>
        <Icon name="language" />
        {language === 'it' ? 'Leggi in inglese' : 'Leggi in italiano'}
      </button>
      <a
        className="ef-action"
        href={portal ? portal.portalUrl : entry.lessonPortalUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        <Icon name="external" />
        <span>
          Guarda sul portale
          <small>
            {portal
              ? `${portal.title}: cerca il minuto ${formatMinute(portal.startMs)} nel player`
              : 'Apre la lezione sul portale Epicode'}
          </small>
        </span>
      </a>
      {isCard && entry.source ? (
        <a
          className="ef-action"
          href={entry.source.portalUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon name="source" />
          <span>
            Fonte
            <small>
              {ORIGIN_LABEL[entry.card.origin]}: {entry.source.title}
            </small>
          </span>
        </a>
      ) : null}
      <button type="button" className="ef-action" onClick={props.onReport}>
        <Icon name="flag" />
        <span>
          Segnala errore
          <small>
            {isCard
              ? 'Correggi una frase della scheda'
              : 'Correggi la domanda o la risposta giusta'}
          </small>
        </span>
      </button>
      <button type="button" className="ef-action" onClick={props.onAsk}>
        <Icon name="ask" />
        <span>
          Chiedi a Claude
          <small>{isCard ? 'Una domanda su questa scheda' : 'Una domanda su questa domanda'}</small>
        </span>
      </button>
      <button type="button" className="ef-action" onClick={props.onGestures}>
        <Icon name="hand" />
        Rivedi i gesti
      </button>
    </Sheet>
  );
}

/** Punto del feed a cui tornare con *Torna dov'ero rimasto*. */
export interface ReturnPoint {
  readonly index: number;
  readonly lessonTitle: string;
  /** Posizione nella lezione, da 1. */
  readonly position: number;
  readonly total: number;
}

/**
 * Indice della materia: capitoli e lezioni. Toccando una lezione si riprende
 * da dove la si era lasciata (o dall'inizio, se mai aperta); *Da capo* la
 * ricomincia. In cima, *Torna dov'ero rimasto* riporta al punto più avanti
 * raggiunto nel feed. All'apertura la lezione corrente è già in vista.
 */
export function ChapterSheet({
  subjectTitle,
  chapters,
  currentLessonId,
  returnPoint,
  onJump,
  onClose,
}: {
  subjectTitle: string;
  chapters: readonly ChapterIndex[];
  currentLessonId: string | null;
  /** Punto più avanti raggiunto, se diverso da quello in vista. */
  returnPoint: ReturnPoint | null;
  onJump: (index: number) => void;
  onClose: () => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'center' });
  }, []);
  return (
    <Sheet title={subjectTitle} subtitle="Salta a un capitolo o a una lezione" onClose={onClose}>
      <div ref={listRef}>
        {returnPoint ? (
          <button
            type="button"
            className="ef-return-row"
            onClick={() => {
              onJump(returnPoint.index);
            }}
          >
            <Icon name="resume" />
            <span>
              Torna dov&apos;ero rimasto
              <small>
                {returnPoint.lessonTitle} · {returnPoint.position}/{returnPoint.total}
              </small>
            </span>
          </button>
        ) : null}
        {chapters.map((chapter) => (
          <section key={chapter.title}>
            <h3 className="ef-chapter">{chapter.title}</h3>
            {chapter.lessons.map((lesson) => {
              const current = lesson.lessonId === currentLessonId;
              const { start, resume } = lesson;
              // Lezione lasciata a metà: si riprende da lì, con «Da capo» per ricominciare.
              const restart = start !== null && resume !== null && resume > start ? start : null;
              const status =
                start === null
                  ? 'da generare'
                  : restart !== null && resume !== null
                    ? `riprendi ${String(resume - start + 1)}/${String(lesson.entries)}`
                    : `${String(lesson.cards)} schede`;
              return (
                <div
                  key={lesson.lessonId}
                  className={`ef-lesson ${current ? 'current' : ''}`}
                  aria-current={current ? 'true' : undefined}
                >
                  <button
                    type="button"
                    className="ef-lesson-go"
                    disabled={lesson.start === null}
                    onClick={() => {
                      const target = lesson.resume ?? lesson.start;
                      if (target !== null) onJump(target);
                    }}
                  >
                    <span>{lesson.title}</span>
                    <small>{status}</small>
                  </button>
                  {restart !== null ? (
                    <button
                      type="button"
                      className="ef-lesson-restart"
                      aria-label={`${lesson.title}: da capo`}
                      onClick={() => {
                        onJump(restart);
                      }}
                    >
                      Da capo
                    </button>
                  ) : null}
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </Sheet>
  );
}
