'use client';

import type { StudyLanguage } from '@epicfeed/feed';
import { answerPoints, autoAdvanceMs, beatText, POINTS, SESSION_MS, storyOf } from '@epicfeed/feed';
import { gradeFromAnswer } from '@epicfeed/review';
import { useRouter } from 'next/navigation';
import * as z from 'zod';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BottomNav } from '@/components/bottom-nav';
import { recordStudyAnswer } from '@/features/review/record';
import type { CardState } from './card-slide';
import { CardSlide } from './card-slide';
import { SPEECH_LANG } from './copy';
import { loadFeed, preferredSubjectId, readCachedFeed, rememberFeedCopy } from './feed-client';
import type { Gesture } from './gestures';
import { Icon, SavedMark } from './icons';
import { preferences, savedCards, stats, useLocalValue } from './local-state';
import type { CardEntry, FeedEntry, SubjectFeed } from './model';
import { buildEntries, chapterIndex, resumeIndex } from './model';
import type { SessionSummary } from './overlays';
import { GestureIntro, SessionEnd } from './overlays';
import type { QuizAnswer } from './quiz-slide';
import { QuizSlide } from './quiz-slide';
import { AskSheet } from '../assistant/ask-sheet';
import { ActionSheet, ChapterSheet } from './sheets';
import { readValue, STORAGE_KEYS, writeValue } from './storage';
import { useProgressSync } from '@/features/review/sync/engine';
import type { LoadState } from './feed-fallback';
import { FeedFallback } from './feed-fallback';
import { FeedHud } from './feed-hud';
import type { Session } from './session';
import { newSession } from './session';
import { feedKeyAction } from './keys';
import { AskPanel, focusAskPanel } from '../desktop/ask-panel';
import { KeysSheet } from '../desktop/keys-sheet';
import { useDesktopLayout, useLessonPanel } from '../desktop/layout';
import { lessonOverview } from '../desktop/lesson-overview';
import { LessonPanel } from '../desktop/lesson-panel';
import { TopNav } from '../desktop/top-nav';
import { useKeyboard } from './use-keyboard';
import { correctedKey, correctSubject } from './report/apply';
import type { ReportResult } from './report/report-sheet';
import { ReportSheet } from './report/report-sheet';
import { reportCorrection, useCorrections } from './report/use-corrections';
import { useSpeech } from './use-speech';

/** Quante schede si disegnano intorno a quella visibile: le altre sono segnaposto vuoti. */
const WINDOW = 2;
const RING_LENGTH = 81.7;
const INITIAL_CARD: CardState = { beat: 0, blank: false };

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

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Feed di studio (M3, ADR 0015): la materia in ordine, una scheda per
 * schermata raccontata a battute, con domande, punti, sessioni da 5 minuti e
 * gesti al posto dei pulsanti. Tutto lo stato di studio resta sul dispositivo;
 * i progressi del ripasso si sincronizzano cifrati (ADR 0018).
 *
 * @param props.account - Utente della sessione (per la sincronizzazione).
 * @param props.preview - Prima lezione disegnata sul server alla prima
 * apertura su questo dispositivo (`feedPreview`), finché non arriva la materia.
 */
export function FeedApp({
  account,
  preview = null,
}: {
  account: string;
  preview?: SubjectFeed | null;
}) {
  useProgressSync(account);
  const router = useRouter();
  const { speaking, speak, stopSpeaking } = useSpeech();
  const prefs = useLocalValue(preferences);
  const saved = useLocalValue(savedCards);
  const [load, setLoad] = useState<LoadState>(() =>
    preview
      ? { status: 'ready', subjects: [], feed: preview, offline: false }
      : { status: 'loading' },
  );
  const [current, setCurrent] = useState(0);
  const [cards, setCards] = useState<Record<string, CardState>>({});
  const [answers, setAnswers] = useState<Record<string, QuizAnswer>>({});
  const [languages, setLanguages] = useState<Record<string, StudyLanguage>>({});
  const [sheet, setSheet] = useState<'actions' | 'chapters' | 'report' | 'ask' | 'keys' | null>(
    null,
  );
  // Modalità desktop (M9): pannelli ai lati e tasti al posto dei gesti.
  const desktop = useDesktopLayout();
  const [panelOpen, togglePanel] = useLessonPanel();
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);
  const { corrections } = useCorrections();
  const [forcedIntro, setForcedIntro] = useState(false);
  const [session, setSession] = useState<Session>(() => newSession(0));
  const [ended, setEnded] = useState(false);
  const [minutes, setMinutes] = useState(0);
  const [toast, setToast] = useState<{ id: number; label: string } | null>(null);
  const [flash, setFlash] = useState<number | null>(null);
  const [attempt, setAttempt] = useState(0);

  const feedRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef(0);
  const restoredFor = useRef<string | null>(null);
  const sessionStarted = useRef(false);
  const scrollFrame = useRef(0);
  /** Contatore per riavviare le animazioni di punti e salvataggio. */
  const nextId = useRef(0);
  /** Anteprima del server: vale solo per il primo caricamento. */
  const previewRef = useRef(preview);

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
      if (request.gestures) setForcedIntro(true);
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
      setLoad({ status: 'ready', subjects: [], feed: cached, offline: false });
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
            setLoad({ ...result, feed: shown });
            return;
          }
          // Materia nuova o aggiornata: la posizione salvata è la scheda che si stava guardando.
          openFeed(result.feed, shown ? null : request.card);
        }
        setLoad(result);
      },
    );
    return () => {
      alive = false;
    };
  }, [attempt, openFeed]);

  const feed = load.status === 'ready' ? load.feed : null;
  // Le correzioni dello studente si applicano qui, sul dispositivo (ADR 0020):
  // la copia scaricata resta quella condivisa.
  const corrected = useMemo(
    () => (feed ? correctSubject(feed, corrections) : null),
    [feed, corrections],
  );
  const shownFeed = corrected?.feed ?? null;
  const entries = useMemo(() => (shownFeed ? buildEntries(shownFeed) : []), [shownFeed]);
  const chapters = useMemo(
    () => (shownFeed ? chapterIndex(shownFeed, entries) : []),
    [shownFeed, entries],
  );
  const isCorrected = (item: FeedEntry) =>
    corrected?.corrected.has(
      correctedKey(item.lessonId, item.type === 'card' ? item.card.id : item.quiz.id),
    ) ?? false;
  const savedKeys = useMemo(() => new Set(saved.map((card) => card.key)), [saved]);
  const entry: FeedEntry | undefined = entries[current];
  const languageOf = useCallback(
    (item: FeedEntry | undefined): StudyLanguage => {
      if (!item) return prefs.language;
      return languages[item.key] ?? (item.type === 'quiz' ? prefs.quizLanguage : prefs.language);
    },
    [languages, prefs.language, prefs.quizLanguage],
  );

  // Riporta lo scroll alla posizione salvata quando arriva una materia.
  useLayoutEffect(() => {
    const element = feedRef.current;
    if (!feed || !element || restoredFor.current === feed.version) return;
    restoredFor.current = feed.version;
    element.scrollTop = currentRef.current * element.clientHeight;
  }, [feed]);

  // Anello dei 5 minuti: aggiornato dal client ogni pochi secondi.
  useEffect(() => {
    if (!feed) return;
    const tick = () => {
      const elapsed = Math.max(0, Date.now() - session.startedAt);
      const ratio = Math.min(1, elapsed / SESSION_MS);
      ringRef.current?.style.setProperty('--ef-ring', String(RING_LENGTH * (1 - ratio)));
      setMinutes(Math.floor(elapsed / 60000));
    };
    tick();
    const id = window.setInterval(tick, 5000);
    return () => {
      window.clearInterval(id);
    };
  }, [feed, session.startedAt]);

  // Avviso dopo una correzione: resta qualche secondo.
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => {
      setNotice(null);
    }, 5000);
    return () => {
      window.clearTimeout(id);
    };
  }, [notice]);

  const scrollToIndex = useCallback(
    (index: number) => {
      const element = feedRef.current;
      if (!element || index < 0 || index >= entries.length) return;
      const reduced = prefersReducedMotion() || !prefs.animations;
      element.scrollTo({
        top: index * element.clientHeight,
        behavior: reduced ? 'auto' : 'smooth',
      });
    },
    [entries.length, prefs.animations],
  );

  const onScroll = () => {
    cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = requestAnimationFrame(() => {
      const element = feedRef.current;
      if (!element || !feed) return;
      const index = Math.round(element.scrollTop / Math.max(1, element.clientHeight));
      if (index === currentRef.current || !entries[index]) return;
      currentRef.current = index;
      setCurrent(index);
      writeValue(STORAGE_KEYS.position(feed.subjectId), entries[index].key);
      stopSpeaking();
      setSession((previous) => ({ ...previous, seen: previous.seen + 1 }));
      if (!ended && Date.now() - session.startedAt >= SESSION_MS) {
        // Sessione completata: si conta qui, anche se poi si chiude l'app senza scegliere.
        setEnded(true);
        stats.set((previous) => ({ ...previous, sessions: previous.sessions + 1 }));
      }
    });
  };

  const award = (points: number) => {
    setSession((previous) => ({ ...previous, points: previous.points + points }));
    stats.set((previous) => ({ ...previous, points: previous.points + points }));
    if (!prefs.points) return;
    nextId.current += 1;
    setToast({ id: nextId.current, label: `+${points}` });
    if (prefs.vibration) {
      try {
        if ('vibrate' in navigator) navigator.vibrate(30);
      } catch {
        // Vibrazione non supportata.
      }
    }
  };

  const updateCard = (key: string, next: CardState) => {
    setCards((previous) => ({ ...previous, [key]: next }));
  };

  const save = (item: CardEntry, toggle: boolean) => {
    if (!feed) return;
    const isSaved = savedKeys.has(item.key);
    if (isSaved && toggle) {
      savedCards.set((list) => list.filter((card) => card.key !== item.key));
      return;
    }
    // Il doppio tocco salva soltanto, non toglie: come un "mi piace".
    if (!isSaved) {
      savedCards.set((list) => [
        {
          key: item.key,
          subjectId: feed.subjectId,
          lessonTitle: item.lessonTitle,
          title: { it: item.card.title.it, en: item.card.title.en },
          savedAt: new Date().toISOString(),
        },
        ...list,
      ]);
    }
    if (!toggle) {
      nextId.current += 1;
      setFlash(nextId.current);
    }
  };

  /** Battuta dopo o prima; oltre i bordi passa alla scheda vicina. */
  const advance = (index: number, direction: 1 | -1, byUser: boolean) => {
    const item = entries[index];
    if (item?.type !== 'card') return;
    const story = storyOf(item.card, languageOf(item));
    const state = cards[item.key] ?? INITIAL_CARD;
    const beatIndex = Math.min(state.beat, story.beats.length - 1);
    if (direction > 0 && story.beats[beatIndex]?.kind === 'key' && story.blank && !state.blank) {
      updateCard(item.key, { beat: beatIndex, blank: true });
      if (byUser) award(POINTS.blank);
      return;
    }
    const next = beatIndex + direction;
    if (next < 0) scrollToIndex(index - 1);
    else if (next >= story.beats.length) scrollToIndex(index + 1);
    else updateCard(item.key, { ...state, beat: next });
  };

  const onGesture = (index: number, gesture: Gesture) => {
    const item = entries[index];
    if (item?.type !== 'card' || sheet || ended) return;
    if (gesture === 'next') advance(index, 1, true);
    else if (gesture === 'previous') advance(index, -1, true);
    else if (gesture === 'save') save(item, false);
    else setSheet('actions');
  };

  const onAnswer = (item: FeedEntry, answer: QuizAnswer, correct: boolean) => {
    if (answers[item.key] !== undefined) return;
    setAnswers((previous) => ({ ...previous, [item.key]: answer }));
    const streak = correct ? session.streak + 1 : 0;
    setSession((previous) => ({
      ...previous,
      answered: previous.answered + 1,
      right: previous.right + (correct ? 1 : 0),
      streak,
      bestStreak: Math.max(previous.bestStreak, streak),
    }));
    stats.set((previous) => ({ ...previous, bestStreak: Math.max(previous.bestStreak, streak) }));
    if (correct) award(answerPoints(streak));
    // Ogni risposta del feed entra nel ripasso del suo concetto (M4, ADR 0017).
    if (item.type === 'quiz' && feed) {
      void recordStudyAnswer({
        subjectId: feed.subjectId,
        conceptKey: item.quiz.conceptKey,
        questionId: item.key,
        source: 'feed',
        grade: gradeFromAnswer(correct),
        language: languageOf(item),
      });
    }
  };

  const listen = () => {
    if (entry?.type !== 'card') return;
    if (speaking === entry.key) {
      stopSpeaking();
      return;
    }
    const language = languageOf(entry);
    const story = storyOf(entry.card, language);
    speak(
      entry.key,
      story.beats
        .map((beat) => beatText(story, beat))
        .filter(Boolean)
        .join('. '),
      SPEECH_LANG[language],
    );
  };

  const toggleLanguage = () => {
    if (!entry) return;
    setLanguages((previous) => ({
      ...previous,
      [entry.key]: languageOf(entry) === 'it' ? 'en' : 'it',
    }));
    stopSpeaking();
  };

  /**
   * Salva le correzioni del foglio *Segnala errore*. Se lo studente aveva
   * già risposto alla domanda con quella che ora è la risposta giusta, il
   * ripasso la conta come giusta.
   */
  const saveReport = (item: FeedEntry, result: ReportResult) => {
    if (!feed) return;
    for (const draft of result.drafts) reportCorrection(feed.subjectId, draft);
    const given = answers[item.key];
    const fix = result.answerFix;
    if (item.type === 'quiz' && fix && given !== undefined) {
      const nowRight =
        fix.kind === 'true_false' ? given === fix.answer : given === fix.correctIndex;
      if (nowRight) {
        void recordStudyAnswer({
          subjectId: feed.subjectId,
          conceptKey: item.quiz.conceptKey,
          questionId: item.key,
          source: 'feed',
          grade: gradeFromAnswer(true),
          language: languageOf(item),
        });
      }
    }
    nextId.current += 1;
    setNotice({ id: nextId.current, text: result.message });
    setSheet(null);
  };

  const finishSession = (again: boolean) => {
    setEnded(false);
    setSession(newSession(Date.now()));
    if (!again) router.push('/profile');
  };

  // Tastiera: le stesse azioni dei gesti.
  useKeyboard((event) => {
    if (sheet || ended || !entry || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
    // Su un pulsante o un link Spazio e Invio restano i loro.
    if (target?.closest('button, a') && (event.key === ' ' || event.key === 'Enter')) return;
    const action = feedKeyAction(event.key, entry, answers[entry.key] !== undefined, desktop);
    if (!action) return;
    event.preventDefault();
    if (action.type === 'beat') advance(current, action.step, true);
    else if (action.type === 'scroll') scrollToIndex(current + action.step);
    else if (action.type === 'save' && entry.type === 'card') save(entry, true);
    else if (action.type === 'actions') setSheet('actions');
    else if (action.type === 'panel') togglePanel();
    else if (action.type === 'help') setSheet('keys');
    else if (action.type === 'ask') {
      stopSpeaking();
      if (desktop) focusAskPanel();
      else setSheet('ask');
    } else if (action.type === 'answer' && entry.type === 'quiz') {
      const quiz = entry.quiz;
      const correct =
        quiz.kind === 'multiple_choice'
          ? action.answer === quiz.correctIndex
          : action.answer === quiz.answer;
      onAnswer(entry, action.answer, correct);
    }
  });

  // Avanzamento automatico alla velocità di lettura (facoltativo, da Io).
  const autoStory = entry?.type === 'card' ? storyOf(entry.card, languageOf(entry)) : null;
  const autoState = entry ? (cards[entry.key] ?? INITIAL_CARD) : INITIAL_CARD;
  const autoBeat = autoStory?.beats[Math.min(autoState.beat, autoStory.beats.length - 1)];
  const autoMs =
    prefs.autoAdvance && autoStory && autoBeat && !sheet && !ended && !speaking
      ? autoAdvanceMs(beatText(autoStory, autoBeat))
      : 0;
  const advanceRef = useRef(advance);
  useEffect(() => {
    advanceRef.current = advance;
  });
  useEffect(() => {
    if (autoMs === 0) return;
    const id = window.setTimeout(() => {
      advanceRef.current(current, 1, false);
    }, autoMs);
    return () => {
      window.clearTimeout(id);
    };
  }, [autoMs, current, autoState.beat, autoState.blank]);

  const showIntro = forcedIntro || (load.status === 'ready' && !prefs.introSeen);
  const summary: SessionSummary = {
    points: session.points,
    minutes: Math.max(1, minutes),
    cards: session.seen,
    right: session.right,
    answered: session.answered,
    bestStreak: session.bestStreak,
  };

  if (load.status !== 'ready' || !feed) {
    return (
      <div className="ef-app">
        <FeedFallback
          load={load}
          onRetry={() => {
            setAttempt((value) => value + 1);
          }}
        />
        {desktop ? <TopNav active="feed" /> : <BottomNav active="feed" />}
      </div>
    );
  }

  const stage = (
    <>
      <FeedHud
        title={entry ? `${entry.chapterTitle} · ${entry.lessonTitle}` : feed.title}
        showPoints={prefs.points}
        points={session.points}
        streak={session.streak}
        minutes={minutes}
        ringRef={ringRef}
        language={languageOf(entry)}
        onChapters={() => {
          setSheet('chapters');
        }}
        onLanguage={toggleLanguage}
      />
      {load.offline ? (
        <p className="ef-hint px-4 pb-1">Sei offline: studi la copia salvata.</p>
      ) : null}

      <main
        ref={feedRef}
        className="ef-feed"
        onScroll={onScroll}
        aria-label={`Feed di ${feed.title}`}
      >
        {entries.map((item, index) => {
          const near = Math.abs(index - current) <= WINDOW;
          const language = languageOf(item);
          return (
            <section
              key={item.key}
              className="ef-slide"
              inert={index !== current}
              aria-roledescription="scheda"
              aria-label={`${index + 1} di ${entries.length}`}
            >
              {near && item.type === 'card' ? (
                <CardSlide
                  entry={item}
                  story={storyOf(item.card, language)}
                  state={cards[item.key] ?? INITIAL_CARD}
                  saved={savedKeys.has(item.key)}
                  corrected={isCorrected(item)}
                  autoMs={index === current ? autoMs : 0}
                  onGesture={(gesture) => {
                    onGesture(index, gesture);
                  }}
                  onRevealBlank={() => {
                    advance(index, 1, true);
                  }}
                />
              ) : null}
              {near && item.type === 'quiz' ? (
                <QuizSlide
                  entry={item}
                  language={language}
                  answer={answers[item.key]}
                  showPoints={prefs.points}
                  corrected={isCorrected(item)}
                  onActions={() => {
                    if (!ended) setSheet('actions');
                  }}
                  onAnswer={(answer, correct) => {
                    onAnswer(item, answer, correct);
                  }}
                />
              ) : null}
            </section>
          );
        })}
      </main>
    </>
  );
  const overview =
    desktop && shownFeed ? lessonOverview(shownFeed, entries, current, languageOf(entry)) : null;

  return (
    <div
      className={desktop ? 'ef-app ef-desk' : 'ef-app'}
      data-motion={prefs.animations ? undefined : 'off'}
      data-panel={desktop ? (panelOpen ? 'open' : 'closed') : undefined}
    >
      {desktop ? (
        <>
          <TopNav
            active="feed"
            end={
              <button
                type="button"
                className="ef-desk-keys"
                onClick={() => {
                  setSheet('keys');
                }}
              >
                <Icon name="keyboard" />
                Tasti
              </button>
            }
          />
          <LessonPanel
            overview={overview}
            open={panelOpen}
            onToggle={togglePanel}
            onChapters={() => {
              setSheet('chapters');
            }}
          />
          <div className="ef-desk-center">{stage}</div>
          {shownFeed ? (
            <AskPanel feed={shownFeed} entry={entry} language={languageOf(entry)} />
          ) : null}
        </>
      ) : (
        <>
          {stage}
          <BottomNav active="feed" />
        </>
      )}

      {toast ? (
        <div
          key={toast.id}
          className="ef-toast"
          aria-hidden="true"
          onAnimationEnd={() => {
            setToast(null);
          }}
        >
          {toast.label}
        </div>
      ) : null}
      {flash ? (
        <div
          key={flash}
          className="ef-saved-flash"
          onAnimationEnd={() => {
            setFlash(null);
          }}
        >
          <SavedMark />
        </div>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {flash ? 'Scheda salvata' : ''}
      </p>

      {sheet === 'actions' && entry ? (
        <ActionSheet
          entry={entry}
          language={languageOf(entry)}
          saved={savedKeys.has(entry.key)}
          speaking={speaking === entry.key}
          onSave={() => {
            if (entry.type === 'card') save(entry, true);
          }}
          onListen={() => {
            listen();
            setSheet(null);
          }}
          onLanguage={() => {
            toggleLanguage();
            setSheet(null);
          }}
          onGestures={() => {
            setSheet(null);
            setForcedIntro(true);
          }}
          onReport={() => {
            stopSpeaking();
            setSheet('report');
          }}
          onAsk={() => {
            stopSpeaking();
            setSheet('ask');
          }}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {sheet === 'report' && entry && shownFeed ? (
        <ReportSheet
          entry={entry}
          language={languageOf(entry)}
          beat={
            entry.type === 'card'
              ? (() => {
                  const story = storyOf(entry.card, languageOf(entry));
                  const state = cards[entry.key] ?? INITIAL_CARD;
                  return story.beats[Math.min(state.beat, story.beats.length - 1)] ?? null;
                })()
              : null
          }
          subject={shownFeed}
          onSave={(result) => {
            saveReport(entry, result);
          }}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {sheet === 'ask' && !desktop && entry && shownFeed ? (
        <AskSheet
          feed={shownFeed}
          entry={entry}
          language={languageOf(entry)}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {notice ? (
        <p key={notice.id} className="ef-notice" role="status">
          {notice.text}
        </p>
      ) : null}
      {sheet === 'chapters' ? (
        <ChapterSheet
          subjectTitle={feed.title}
          chapters={chapters}
          currentLessonId={entry?.lessonId ?? null}
          onJump={(index) => {
            setSheet(null);
            // Il salto è lungo: niente animazione, si arriva subito.
            const element = feedRef.current;
            if (element) element.scrollTop = index * element.clientHeight;
          }}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {ended ? (
        <SessionEnd
          summary={summary}
          showPoints={prefs.points}
          onAgain={() => {
            finishSession(true);
          }}
          onClose={() => {
            finishSession(false);
          }}
        />
      ) : null}
      {sheet === 'keys' ? (
        <KeysSheet
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {showIntro && desktop ? (
        <KeysSheet
          onClose={() => {
            setForcedIntro(false);
            preferences.set((previous) => ({ ...previous, introSeen: true }));
          }}
        />
      ) : null}
      {showIntro && !desktop ? (
        <GestureIntro
          onDone={() => {
            setForcedIntro(false);
            preferences.set((previous) => ({ ...previous, introSeen: true }));
          }}
        />
      ) : null}
    </div>
  );
}
