'use client';

import type { StudyLanguage } from '@epicfeed/feed';
import { answerPoints, autoAdvanceMs, beatText, POINTS, sessionMs, storyOf } from '@epicfeed/feed';
import { gradeFromAnswer } from '@epicfeed/review';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BottomNav } from '@/components/bottom-nav';
import { recordStudyAnswer } from '@/features/review/record';
import type { CardState } from './card-slide';
import { CardSlide } from './card-slide';
import { SPEECH_LANG } from './copy';
import type { Gesture } from './gestures';
import { Icon, SavedMark } from './icons';
import { preferences, savedCards, stats, useLocalValue } from './local-state';
import type { CardEntry, FeedEntry, SubjectFeed } from './model';
import { advanceProgress, buildEntries, chapterIndex, EMPTY_PROGRESS, indexOfKey } from './model';
import type { SessionSummary } from './overlays';
import { GestureIntro, SessionEnd } from './overlays';
import type { QuizAnswer } from './quiz-slide';
import { QuizSlide } from './quiz-slide';
import { AskSheet } from '../assistant/ask-sheet';
import { ActionSheet, ChapterSheet, type ReturnPoint } from './sheets';
import { progressSchema, readValue, STORAGE_KEYS, writeValue } from './storage';
import { useProgressSync } from '@/features/review/sync/engine';
import { notifyProgress, onProgress } from '@/features/review/progress-store';
import { markFeedMove } from './feed-marks';
import * as z from 'zod';
import { FeedFallback } from './feed-fallback';
import { FeedHud } from './feed-hud';
import { newSession } from './session';
import { feedKeyAction } from './keys';
import { AskPanel, focusAskPanel } from '../desktop/ask-panel';
import { KeysSheet } from '../desktop/keys-sheet';
import { useDesktopLayout, useLessonPanel } from '../desktop/layout';
import { lessonOverview } from '../desktop/lesson-overview';
import { LessonPanel } from '../desktop/lesson-panel';
import { TopNav } from '../desktop/top-nav';
import { useKeyboard } from './use-keyboard';
import { useFeedLoad } from './use-feed-load';
import { correctedKey, correctSubject } from './report/apply';
import type { ReportResult } from './report/report-sheet';
import { ReportSheet } from './report/report-sheet';
import { reportCorrection, useCorrections } from './report/use-corrections';
import { useSpeech } from './use-speech';
import { CourseSheet } from './course-sheet';
import { courseBadge, courseSummaries } from './courses';
import { readCachedFeed } from './feed-client';

/** Quante schede si disegnano intorno a quella visibile: le altre sono segnaposto vuoti. */
const WINDOW = 2;
const RING_LENGTH = 81.7;
const INITIAL_CARD: CardState = { beat: 0, blank: false };

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Feed di studio (M3, ADR 0015): la materia in ordine, una scheda per
 * schermata raccontata a battute, con domande, punti, sessioni a durata scelta e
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
  /** Durata della sessione scelta in Io (ADR 0026). */
  const sessionLength = sessionMs(prefs.sessionMinutes);
  const saved = useLocalValue(savedCards);
  const [cards, setCards] = useState<Record<string, CardState>>({});
  const [answers, setAnswers] = useState<Record<string, QuizAnswer>>({});
  const [languages, setLanguages] = useState<Record<string, StudyLanguage>>({});
  const [sheet, setSheet] = useState<
    'actions' | 'chapters' | 'courses' | 'report' | 'ask' | 'keys' | null
  >(null);
  // Modalità desktop (M9): pannelli ai lati e tasti al posto dei gesti.
  const desktop = useDesktopLayout();
  const [panelOpen, togglePanel] = useLessonPanel();
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);
  const { corrections } = useCorrections();
  const [forcedIntro, setForcedIntro] = useState(false);
  const [ended, setEnded] = useState(false);
  const [minutes, setMinutes] = useState(0);
  const [toast, setToast] = useState<{ id: number; label: string } | null>(null);
  const [flash, setFlash] = useState<number | null>(null);
  const { load, retry, switchSubject, current, setCurrent, currentRef, session, setSession } =
    useFeedLoad(preview, () => {
      setForcedIntro(true);
    });

  const feedRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const restoredFor = useRef<string | null>(null);
  /** `true` dopo il primo spostamento in questa apertura del feed. */
  const movedRef = useRef(false);
  const scrollFrame = useRef(0);
  /** Contatore per riavviare le animazioni di punti e salvataggio. */
  const nextId = useRef(0);

  const feed = load.status === 'ready' ? load.feed : null;
  // Le correzioni dello studente si applicano qui, sul dispositivo (ADR 0020):
  // la copia scaricata resta quella condivisa.
  const corrected = useMemo(
    () => (feed ? correctSubject(feed, corrections) : null),
    [feed, corrections],
  );
  const shownFeed = corrected?.feed ?? null;
  const entries = useMemo(() => (shownFeed ? buildEntries(shownFeed) : []), [shownFeed]);
  /** Punto a cui tornare dopo un salto indietro dall'indice (pulsante sopra la barra). */
  const [returnTo, setReturnTo] = useState<number | null>(null);

  /** Avanzamento salvato sul dispositivo: ultimo elemento per lezione e punto più avanti. */
  const readProgress = useCallback(
    () =>
      feed
        ? readValue(STORAGE_KEYS.progress(feed.subjectId), progressSchema, EMPTY_PROGRESS)
        : EMPTY_PROGRESS,
    [feed],
  );
  /** Registra l'arrivo a un elemento nell'avanzamento. */
  const recordProgress = useCallback(
    (index: number) => {
      if (!feed) return;
      const before = readProgress();
      const after = advanceProgress(before, entries, index);
      if (after !== before) writeValue(STORAGE_KEYS.progress(feed.subjectId), after);
    },
    [feed, entries, readProgress],
  );
  /** Indice e punto più avanti, letti solo quando l'indice si apre. */
  const chapterSheet = useMemo(() => {
    if (sheet !== 'chapters' || !shownFeed) return null;
    const progress = readProgress();
    const furthest = indexOfKey(entries, progress.furthest);
    const target = furthest === null ? undefined : entries[furthest];
    let returnPoint: ReturnPoint | null = null;
    if (furthest !== null && target && furthest !== current) {
      const inLesson = entries.filter((item) => item.lessonId === target.lessonId);
      returnPoint = {
        index: furthest,
        lessonTitle: target.lessonTitle,
        position: inLesson.indexOf(target) + 1,
        total: inLesson.length,
      };
    }
    return { chapters: chapterIndex(shownFeed, entries, progress), returnPoint, furthest };
  }, [sheet, shownFeed, entries, readProgress, current]);
  /** Corsi per *Cosa studi oggi?*, letti dal dispositivo solo quando il foglio si apre. */
  const courses = useMemo(() => {
    if (sheet !== 'courses' || !feed || load.status !== 'ready') return null;
    return courseSummaries(load.subjects, feed, {
      feed: (subjectId) => readCachedFeed(subjectId),
      position: (subjectId) =>
        readValue(STORAGE_KEYS.position(subjectId), z.string(), null as string | null),
      progress: (subjectId) =>
        readValue(STORAGE_KEYS.progress(subjectId), progressSchema, EMPTY_PROGRESS),
    });
  }, [sheet, feed, load]);
  /** Passa a un altro corso, dal punto in cui lo si era lasciato. */
  const chooseCourse = (subjectId: string) => {
    setSheet(null);
    stopSpeaking();
    setReturnTo(null);
    // Nel nuovo corso non ci si è ancora mossi: il punto dell'altro dispositivo vale ancora.
    movedRef.current = false;
    switchSubject(subjectId);
  };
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
    recordProgress(currentRef.current);
  }, [feed, currentRef, recordProgress]);

  // Punto arrivato dall'altro dispositivo (ADR 0024): se qui non ci si è
  // ancora mossi, si riprende da lì; altrimenti resta in Indice › Torna dov'ero.
  useEffect(() => {
    if (!feed) return;
    return onProgress(() => {
      if (movedRef.current) return;
      const key = readValue(
        STORAGE_KEYS.position(feed.subjectId),
        z.string(),
        null as string | null,
      );
      const index = indexOfKey(entries, key);
      const element = feedRef.current;
      if (index === null || index === currentRef.current || !element) return;
      currentRef.current = index;
      setCurrent(index);
      element.scrollTop = index * element.clientHeight;
    });
  }, [feed, entries, currentRef, setCurrent]);

  // Anello della sessione: aggiornato dal client ogni pochi secondi.
  useEffect(() => {
    if (!feed) return;
    const tick = () => {
      const elapsed = Math.max(0, Date.now() - session.startedAt);
      const ratio = Math.min(1, elapsed / sessionLength);
      ringRef.current?.style.setProperty('--ef-ring', String(RING_LENGTH * (1 - ratio)));
      setMinutes(Math.floor(elapsed / 60000));
    };
    tick();
    const id = window.setInterval(tick, 5000);
    return () => {
      window.clearInterval(id);
    };
  }, [feed, session.startedAt, sessionLength]);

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

  /** Salto lungo (indice, Torna dov'ero rimasto): niente animazione, si arriva subito. */
  const jumpTo = (index: number) => {
    const element = feedRef.current;
    if (element) element.scrollTop = index * element.clientHeight;
  };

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
      recordProgress(index);
      // Spostamento vero: il punto si sincronizza con gli altri dispositivi.
      movedRef.current = true;
      markFeedMove(feed.subjectId);
      notifyProgress();
      if (returnTo !== null && index >= returnTo) setReturnTo(null);
      stopSpeaking();
      setSession((previous) => ({ ...previous, seen: previous.seen + 1 }));
      if (!ended && Date.now() - session.startedAt >= sessionLength) {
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
        <FeedFallback load={load} onRetry={retry} />
        {desktop ? <TopNav active="feed" /> : <BottomNav active="feed" />}
      </div>
    );
  }

  const stage = (
    <>
      <FeedHud
        course={desktop && panelOpen ? null : { badge: courseBadge(feed.title), title: feed.title }}
        title={entry ? entry.lessonTitle : feed.title}
        label={entry ? `${entry.chapterTitle} · ${entry.lessonTitle}` : feed.title}
        showPoints={prefs.points}
        points={session.points}
        streak={session.streak}
        minutes={minutes}
        ringRef={ringRef}
        language={languageOf(entry)}
        onCourses={() => {
          setSheet('courses');
        }}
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
            course={{ badge: courseBadge(feed.title), title: feed.title }}
            onCourses={() => {
              setSheet('courses');
            }}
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
      {returnTo !== null && sheet === null && !ended ? (
        <button
          type="button"
          className="ef-return-pill"
          onClick={() => {
            jumpTo(returnTo);
            setReturnTo(null);
          }}
        >
          <Icon name="resume" />
          Torna dov&apos;ero rimasto
        </button>
      ) : null}
      {courses ? (
        <CourseSheet
          courses={courses}
          offline={load.offline}
          anchored={desktop && panelOpen}
          onChoose={chooseCourse}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {chapterSheet ? (
        <ChapterSheet
          subjectTitle={feed.title}
          chapters={chapterSheet.chapters}
          currentLessonId={entry?.lessonId ?? null}
          returnPoint={chapterSheet.returnPoint}
          onJump={(index) => {
            setSheet(null);
            const { furthest } = chapterSheet;
            setReturnTo(furthest !== null && index < furthest ? furthest : null);
            jumpTo(index);
          }}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {ended ? (
        <SessionEnd
          summary={summary}
          sessionMinutes={prefs.sessionMinutes}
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
