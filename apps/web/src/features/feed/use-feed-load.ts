'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import * as z from 'zod';
import type { LoadState } from './feed-fallback';
import type { StudySubjectSummary } from './feed-client';
import { loadFeed, preferredSubjectId, readCachedFeed, rememberFeedCopy } from './feed-client';
import type { SubjectFeed } from './model';
import { buildEntries, resumeIndex } from './model';
import type { Session } from './session';
import { newSession } from './session';
import { readValue, STORAGE_KEYS, writeValue } from './storage';

/** Parametri dell'indirizzo: scheda da aprire (da *Salvati*), materia, gesti da rivedere. */
function readRequest() {
  const params = new URLSearchParams(window.location.search);
  const request = {
    card: params.get('card'),
    subject: params.get('subject'),
    gestures: params.get('gesti') === '1',
  };
  if (params.size > 0) window.history.replaceState(null, '', window.location.pathname);
  return request;
}

/** Corsi già noti dallo stato precedente (per la scelta del corso). */
function knownSubjects(state: LoadState): readonly StudySubjectSummary[] {
  return state.status === 'ready' || state.status === 'empty' ? state.subjects : [];
}

/**
 * Corsi da mostrare dopo un caricamento: offline il server non li manda, e si
 * tengono quelli già noti invece di restare con il solo corso nel feed.
 */
function keepSubjects(
  result: { readonly subjects: readonly StudySubjectSummary[]; readonly offline: boolean },
  previous: LoadState,
): readonly StudySubjectSummary[] {
  return result.offline && result.subjects.length === 0 ? knownSubjects(previous) : result.subjects;
}

/**
 * Caricamento della materia del feed e scheda da cui partire: prima la copia
 * sul dispositivo, poi il server con l'ETag (estratto da `FeedApp`). Tiene
 * anche la sessione da 5 minuti, che parte con la prima materia mostrata.
 *
 * @param preview - Prima lezione disegnata dal server, finché non arriva la materia.
 * @param onGestures - Chiamata se l'indirizzo chiede di rivedere i gesti (`?gesti=1`).
 * @returns Stato del caricamento, scheda visibile e sessione.
 */
export function useFeedLoad(preview: SubjectFeed | null, onGestures: () => void) {
  const [load, setLoad] = useState<LoadState>(() =>
    preview
      ? { status: 'ready', subjects: [], feed: preview, offline: false }
      : { status: 'loading' },
  );
  const [current, setCurrent] = useState(0);
  const [session, setSession] = useState<Session>(() => newSession(0));
  const [attempt, setAttempt] = useState(0);
  const currentRef = useRef(0);
  const sessionStarted = useRef(false);
  /** Anteprima del server: vale solo per il primo caricamento. */
  const previewRef = useRef(preview);
  const onGesturesRef = useRef(onGestures);
  useEffect(() => {
    onGesturesRef.current = onGestures;
  });

  /**
   * Apre una materia sulla scheda giusta: quella chiesta, altrimenti l'ultima
   * vista (`position`). La posizione si salva subito, così anche una scheda
   * aperta da *Salvati* resta il punto da cui riprendere.
   */
  const openFeed = useCallback((subjectFeed: SubjectFeed, requestedCard: string | null) => {
    const positionKey = STORAGE_KEYS.position(subjectFeed.subjectId);
    const position = requestedCard ?? readValue(positionKey, z.string(), null as string | null);
    const list = buildEntries(subjectFeed);
    const index = resumeIndex(list, position);
    currentRef.current = index;
    setCurrent(index);
    if (list[index]) writeValue(positionKey, list[index].key);
    // La sessione da 5 minuti parte con la prima materia mostrata, non a ogni aggiornamento.
    if (!sessionStarted.current) {
      sessionStarted.current = true;
      setSession(newSession(Date.now()));
    }
  }, []);

  // Caricamento: prima la copia sul dispositivo (subito, senza rete), poi la
  // risposta del server con l'ETag; se la materia è cambiata la si sostituisce
  // restando sulla scheda che si sta guardando.
  useEffect(() => {
    let alive = true;
    let shown: SubjectFeed | null = null;
    const request = readRequest();
    void Promise.resolve().then(() => {
      if (!alive) return;
      if (request.gestures) onGesturesRef.current();
      const subjectId = preferredSubjectId(undefined, request.subject);
      const cached = subjectId ? readCachedFeed(subjectId) : null;
      if (!cached) {
        // Prima apertura: si studia l'anteprima del server finché arriva la materia intera.
        const first = previewRef.current;
        previewRef.current = null;
        if (first) {
          shown = first;
          openFeed(first, request.card);
        }
        return;
      }
      rememberFeedCopy();
      shown = cached;
      openFeed(cached, request.card);
      setLoad((previous) => ({
        status: 'ready',
        subjects: knownSubjects(previous),
        feed: cached,
        offline: false,
      }));
    });
    void loadFeed((input, init) => fetch(input, init), undefined, request.subject).then(
      (result) => {
        if (!alive) return;
        if (result.status === 'unauthorized') {
          window.location.assign('/login');
          return;
        }
        if (result.status === 'error' && shown) {
          // Server irraggiungibile: si continua sulla copia, con l'avviso.
          setLoad((previous) =>
            previous.status === 'ready' ? { ...previous, offline: true } : result,
          );
          return;
        }
        if (result.status === 'ready') {
          const same =
            shown?.subjectId === result.feed.subjectId && shown.version === result.feed.version;
          if (same && shown) {
            // Stessa materia: si tiene l'oggetto già mostrato (niente ricalcoli né salti).
            const kept = shown;
            setLoad((previous) => ({
              ...result,
              subjects: keepSubjects(result, previous),
              feed: kept,
            }));
            return;
          }
          // Materia nuova o aggiornata: la posizione salvata è la scheda che si stava guardando.
          openFeed(result.feed, shown ? null : request.card);
        }
        setLoad((previous) =>
          result.status === 'ready'
            ? { ...result, subjects: keepSubjects(result, previous) }
            : result,
        );
      },
    );
    return () => {
      alive = false;
    };
  }, [attempt, openFeed]);

  const retry = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  /**
   * Passa a un altro corso: diventa quello preferito e si ricarica il feed,
   * che riparte dalla copia sul dispositivo (se c'è) e dal punto salvato per
   * quel corso. Senza copia si vede il caricamento finché arriva dal server.
   * La sessione da 5 minuti continua.
   */
  const switchSubject = useCallback((subjectId: string) => {
    writeValue(STORAGE_KEYS.subject, subjectId);
    if (!readCachedFeed(subjectId)) setLoad({ status: 'loading' });
    setAttempt((value) => value + 1);
  }, []);

  return { load, retry, switchSubject, current, setCurrent, currentRef, session, setSession };
}
