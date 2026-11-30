'use client';

import type { StudyContext } from '@epicfeed/assistant';
import type { StudyLanguage } from '@epicfeed/feed';
import { storyOf } from '@epicfeed/feed';
import type { BookDetail } from '@epicfeed/library';
import { gradeFromAnswer } from '@epicfeed/review';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AskConversationSheet } from '../assistant/ask-sheet';
import type { CardState } from '../feed/card-slide';
import { CardSlide } from '../feed/card-slide';
import type { Gesture } from '../feed/gestures';
import { Icon } from '../feed/icons';
import { preferences, useLocalValue } from '../feed/local-state';
import type { QuizAnswer } from '../feed/quiz-slide';
import { QuizSlide } from '../feed/quiz-slide';
import { Sheet } from '../feed/sheets';
import { useKeyboard } from '../feed/use-keyboard';
import { recordStudyAnswer } from '../review/record';
import { BookCover } from './book-cover';
import type { LibraryResult } from './library-client';
import { coverUrl, getBook, getChapter, readCachedChapter, updateBook } from './library-client';
import type { BookPassage, ChapterFeed, ReaderEntry } from './reader-model';
import {
  bookSubjectId,
  buildChapterEntries,
  cardContext,
  chapterToOpen,
  entryPage,
  ideaContext,
  passageContext,
  passageTranslation,
  positionCaption,
  splitContext,
} from './reader-model';
import { advancePosition, readingPositions, savedBookItems } from './reading-state';
import { BookPanel } from './book-panel';
import { AskConversation } from '../assistant/ask-sheet';
import { useDesktopLayout, useLessonPanel } from '../desktop/layout';

/** Quante schermate si disegnano intorno a quella visibile. */
const WINDOW = 2;
/** Id del campo della domanda nel pannello destro (modalità desktop). */
const READER_ASK_INPUT = 'reader-ask-question';
const INITIAL_CARD: CardState = { beat: 0, blank: false };

type BookState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'ready'; readonly book: BookDetail };

type ChapterState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'none' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'ready'; readonly chapter: ChapterFeed; readonly offline: boolean };

type ReaderSheet =
  | { readonly kind: 'page'; readonly passage: BookPassage }
  | { readonly kind: 'ask'; readonly context: StudyContext; readonly subtitle: string }
  | { readonly kind: 'study' };

/** Stato del libro dall'esito della chiamata. */
function toBookState(result: LibraryResult<BookDetail>): BookState {
  return result.status === 'ok'
    ? { kind: 'ready', book: result.value }
    : { kind: 'failed', message: result.message };
}

/**
 * Lettore di un libro (M7, ADR 0022): un capitolo alla volta, una schermata
 * per volta come il feed. L'idea chiave del capitolo, in *Studiare* le
 * schede a battute e le domande (che entrano nel ripasso del libro), poi i
 * passaggi chiave con *Salva*, *Chiedi*, *Pagina* (capitolo, pagina e
 * paragrafo intero) e, per un libro in lettura, *Studia*. Il punto di
 * lettura resta sul dispositivo.
 *
 * @param props.bookId - Libro.
 * @param props.requestedChapter - Capitolo chiesto dall'indirizzo (`?c=`).
 */
export function BookReader({
  bookId,
  requestedChapter,
}: {
  bookId: string;
  requestedChapter: number | null;
}) {
  const router = useRouter();
  const prefs = useLocalValue(preferences);
  const saved = useLocalValue(savedBookItems);
  const [bookState, setBookState] = useState<BookState>({ kind: 'loading' });
  const [position, setPosition] = useState<number | null>(null);
  const [chapterState, setChapterState] = useState<ChapterState>({ kind: 'loading' });
  const [current, setCurrent] = useState(0);
  const [cards, setCards] = useState<Record<string, CardState>>({});
  const [answers, setAnswers] = useState<Record<string, QuizAnswer>>({});
  const [language, setLanguage] = useState<StudyLanguage | null>(null);
  const [sheet, setSheet] = useState<ReaderSheet | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Modalità desktop (M9): libro e capitoli a sinistra, Chiedi e Pagina a destra.
  const desktop = useDesktopLayout();
  const [panelOpen, togglePanel] = useLessonPanel();
  const [deskTab, setDeskTab] = useState<'ask' | 'page'>('ask');

  const feedRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef(0);
  const restoredFor = useRef<string | null>(null);
  const scrollFrame = useRef(0);

  // Il libro, poi il capitolo da cui riprendere.
  useEffect(() => {
    let active = true;
    void getBook(bookId).then((result) => {
      if (!active) return;
      const state = toBookState(result);
      setBookState(state);
      if (state.kind !== 'ready') return;
      const saved = readingPositions.get()[bookId]?.chapter ?? null;
      const chapter = chapterToOpen(state.book, requestedChapter, saved);
      if (chapter) setPosition(chapter.position);
      else setChapterState({ kind: 'none' });
    });
    return () => {
      active = false;
    };
  }, [bookId, requestedChapter]);

  // Il capitolo: prima la copia sul dispositivo, poi il server.
  useEffect(() => {
    if (position === null) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      const cached = readCachedChapter(bookId, position);
      setChapterState(
        cached ? { kind: 'ready', chapter: cached, offline: false } : { kind: 'loading' },
      );
    });
    void getChapter(bookId, position).then((result) => {
      if (!active) return;
      if (result.status === 'ok') {
        setChapterState((previous) =>
          previous.kind === 'ready' &&
          previous.chapter.generatedAt === result.value.chapter.generatedAt
            ? { ...previous, offline: result.value.offline }
            : { kind: 'ready', ...result.value },
        );
      } else {
        setChapterState((previous) =>
          previous.kind === 'ready'
            ? { ...previous, offline: true }
            : { kind: 'failed', message: result.message },
        );
      }
    });
    return () => {
      active = false;
    };
  }, [bookId, position]);

  const book = bookState.kind === 'ready' ? bookState.book : null;
  const chapter = chapterState.kind === 'ready' ? chapterState.chapter : null;
  const entries = useMemo(
    () => (book && chapter ? buildChapterEntries(book, chapter) : []),
    [book, chapter],
  );
  const chapterInfo = book?.chapters.find((item) => item.position === position) ?? null;
  const entry: ReaderEntry | undefined = entries[current];
  const studyLanguage = language ?? prefs.language;
  const savedKeys = useMemo(() => new Set(saved.map((item) => item.key)), [saved]);

  /** Ricorda il punto di lettura (e se il capitolo è finito). */
  const remember = useCallback(
    (item: ReaderEntry, chapterPosition: number) => {
      readingPositions.set((previous) => ({
        ...previous,
        [bookId]: advancePosition(
          previous[bookId],
          chapterPosition,
          item.key,
          item.type === 'end',
          new Date(),
        ),
      }));
    },
    [bookId],
  );

  // Quando arriva un capitolo si torna all'elemento salvato, oppure all'inizio.
  useLayoutEffect(() => {
    const element = feedRef.current;
    if (!chapter || !element) return;
    const id = `${chapter.bookId}:${String(chapter.position)}:${chapter.generatedAt}`;
    if (restoredFor.current === id) return;
    restoredFor.current = id;
    const savedKey = readingPositions.get()[bookId]?.key;
    const found = entries.findIndex((item) => item.key === savedKey);
    const index = found < 0 ? 0 : found;
    currentRef.current = index;
    setCurrent(index);
    element.scrollTop = index * element.clientHeight;
    const first = entries[index];
    if (first) remember(first, chapter.position);
  }, [chapter, entries, bookId, remember]);

  // Barra di avanzamento nel capitolo (stile impostato dal client: la CSP lo consente).
  useEffect(() => {
    const ratio = entries.length > 1 ? current / (entries.length - 1) : 0;
    barRef.current?.style.setProperty('--ef-read', String(ratio));
  }, [current, entries.length]);

  const scrollToIndex = useCallback(
    (index: number) => {
      const element = feedRef.current;
      if (!element || index < 0 || index >= entries.length) return;
      const reduced =
        window.matchMedia('(prefers-reduced-motion: reduce)').matches || !prefs.animations;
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
      if (!element || !chapter) return;
      const index = Math.round(element.scrollTop / Math.max(1, element.clientHeight));
      const item = entries[index];
      if (index === currentRef.current || !item) return;
      currentRef.current = index;
      setCurrent(index);
      remember(item, chapter.position);
    });
  };

  const save = (item: ReaderEntry, toggle: boolean) => {
    if (!chapter || (item.type !== 'passage' && item.type !== 'card')) return;
    if (savedKeys.has(item.key)) {
      if (toggle) savedBookItems.set((list) => list.filter((saved) => saved.key !== item.key));
      return;
    }
    savedBookItems.set((list) => [
      {
        key: item.key,
        bookId,
        chapter: chapter.position,
        text: item.type === 'passage' ? item.passage.quote : item.entry.card.title[studyLanguage],
        page: item.type === 'passage' ? (item.passage.page ?? null) : item.page,
        savedAt: new Date().toISOString(),
      },
      ...list,
    ]);
  };

  /** Battuta dopo o prima di una scheda; oltre i bordi passa alla schermata vicina. */
  const advance = (index: number, direction: 1 | -1) => {
    const item = entries[index];
    if (item?.type !== 'card') return;
    const story = storyOf(item.entry.card, studyLanguage);
    const state = cards[item.key] ?? INITIAL_CARD;
    const beatIndex = Math.min(state.beat, story.beats.length - 1);
    if (direction > 0 && story.beats[beatIndex]?.kind === 'key' && story.blank && !state.blank) {
      setCards((previous) => ({ ...previous, [item.key]: { beat: beatIndex, blank: true } }));
      return;
    }
    const next = beatIndex + direction;
    if (next < 0) scrollToIndex(index - 1);
    else if (next >= story.beats.length) scrollToIndex(index + 1);
    else setCards((previous) => ({ ...previous, [item.key]: { ...state, beat: next } }));
  };

  /** Contesto per *Chiedi* sull'elemento: passaggio, scheda o idea del capitolo. */
  const contextFor = (item: ReaderEntry): StudyContext | null => {
    if (!book || !chapter) return null;
    if (item.type === 'passage') return passageContext(book, chapter, item.passage);
    if (item.type === 'card') return cardContext(book, chapter, item.entry);
    return ideaContext(book, chapter);
  };

  const ask = (item: ReaderEntry | undefined) => {
    if (!book || !chapter || !item) return;
    if (desktop) {
      // In desktop la conversazione è già aperta a destra: ci si porta il cursore.
      setDeskTab('ask');
      requestAnimationFrame(() => {
        document.getElementById(READER_ASK_INPUT)?.focus();
      });
      return;
    }
    const context = contextFor(item);
    if (context) setSheet({ kind: 'ask', context, subtitle: `${book.title} · ${chapter.title}` });
  };

  const showPage = (passage: BookPassage) => {
    if (desktop) setDeskTab('page');
    else setSheet({ kind: 'page', passage });
  };

  const onGesture = (index: number, gesture: Gesture) => {
    const item = entries[index];
    if (item?.type !== 'card' || sheet) return;
    if (gesture === 'next') advance(index, 1);
    else if (gesture === 'previous') advance(index, -1);
    else if (gesture === 'save') save(item, false);
    else ask(item);
  };

  const onAnswer = (item: ReaderEntry, answer: QuizAnswer, correct: boolean) => {
    if (item.type !== 'quiz' || answers[item.key] !== undefined) return;
    setAnswers((previous) => ({ ...previous, [item.key]: answer }));
    // Le risposte dei libri entrano nel ripasso del libro (filtro *Libri* del Ripasso).
    void recordStudyAnswer({
      subjectId: bookSubjectId(bookId),
      conceptKey: item.entry.quiz.conceptKey,
      questionId: item.key,
      source: 'feed',
      grade: gradeFromAnswer(correct),
      language: prefs.quizLanguage,
    });
  };

  /** *Studia*: il libro passa in modalità studio e torna in coda per Claude Desktop. */
  const study = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const result = await updateBook(bookId, { mode: 'study' });
    setBusy(false);
    if (result.status === 'ok') router.push(`/library/${bookId}`);
    else setProblem(result.message);
  };

  const openChapter = (next: number) => {
    setSheet(null);
    setCards({});
    setAnswers({});
    setPosition(next);
  };

  useKeyboard((event) => {
    if (sheet || !entry) return;
    const target = event.target as HTMLElement | null;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
    // Su un pulsante o un link Spazio e Invio restano i loro.
    if (target?.closest('button, a') && (event.key === ' ' || event.key === 'Enter')) return;
    const key = event.key.toLowerCase();
    if (key === 'arrowright' || key === ' ') {
      if (entry.type === 'card') advance(current, 1);
      else scrollToIndex(current + 1);
    } else if (key === 'arrowleft') {
      if (entry.type === 'card') advance(current, -1);
      else scrollToIndex(current - 1);
    } else if (key === 'arrowdown' || key === 'pagedown' || key === 'j') scrollToIndex(current + 1);
    else if (key === 'arrowup' || key === 'pageup' || key === 'k') scrollToIndex(current - 1);
    else if (key === 's') save(entry, true);
    else if (key === 'c') ask(entry);
    else if (key === '[' && desktop) togglePanel();
    else return;
    event.preventDefault();
  });

  if (bookState.kind === 'loading' || (book && chapterState.kind === 'loading')) {
    return (
      <p className="ef-lib-reading" role="status">
        Apro il libro…
      </p>
    );
  }
  if (bookState.kind === 'failed' || chapterState.kind === 'failed' || !book) {
    return (
      <div className="ef-lib-pick">
        <p className="ef-lib-problem" role="alert">
          {bookState.kind === 'failed'
            ? bookState.message
            : chapterState.kind === 'failed'
              ? chapterState.message
              : 'Non riesco ad aprire il libro.'}
        </p>
        <Link href={`/library/${bookId}`} className="ef-link">
          Torna al libro
        </Link>
      </div>
    );
  }
  if (!chapter) {
    return (
      <div className="ef-lib-pick">
        <p>Nessun capitolo è ancora pronto: il feed lo crea Claude Desktop sul PC.</p>
        <Link href={`/library/${bookId}`} className="ef-link">
          Torna al libro
        </Link>
      </div>
    );
  }

  const page = entryPage(entry, chapterInfo);
  const readMode = book.mode === 'read';

  const reader = (
    <>
      <header className="ef-reader-top">
        <Link
          href={`/library/${bookId}`}
          className="ef-reader-book"
          aria-label={`${book.title}: torna al libro`}
        >
          <BookCover title={book.title} format={book.format} src={coverUrl(book)} size="tiny" />
          <span>
            <strong>{book.title}</strong>
            <small>{positionCaption(chapter.position, page)}</small>
          </span>
        </Link>
        <button
          type="button"
          className="ef-reader-lang"
          aria-label={`${studyLanguage.toUpperCase()}: ${studyLanguage === 'it' ? 'passa all’inglese' : 'passa all’italiano'}`}
          onClick={() => {
            setLanguage(studyLanguage === 'it' ? 'en' : 'it');
          }}
        >
          {studyLanguage.toUpperCase()}
        </button>
        <span className="ef-cover-badge ef-reader-mode">{readMode ? 'lettura' : 'studio'}</span>
        <div ref={barRef} className="ef-reader-bar" aria-hidden="true" />
      </header>
      {chapterState.kind === 'ready' && chapterState.offline ? (
        <p className="ef-hint px-4 pb-1">Sei offline: leggi la copia salvata.</p>
      ) : null}
      {problem ? (
        <p className="ef-lib-problem px-4" role="alert">
          {problem}
        </p>
      ) : null}

      <main
        ref={feedRef}
        className="ef-feed ef-reader-feed"
        onScroll={onScroll}
        aria-label={`${book.title}, ${chapter.title}`}
      >
        {entries.map((item, index) => {
          const near = Math.abs(index - current) <= WINDOW;
          return (
            <section
              key={item.key}
              className="ef-slide"
              inert={index !== current}
              aria-roledescription="schermata"
              aria-label={`${String(index + 1)} di ${String(entries.length)}`}
            >
              {near && item.type === 'idea' ? (
                <ReaderPage
                  kicker={`Capitolo ${String(chapter.position + 1)}`}
                  rail={
                    <RailButton
                      icon="ask"
                      label="Chiedi"
                      onClick={() => {
                        ask(item);
                      }}
                    />
                  }
                >
                  <h2 className="ef-reader-chapter">{chapter.title}</h2>
                  <p className="ef-reader-idea">{chapter.feed.idea[studyLanguage]}</p>
                  <span className="ef-hint">
                    {readMode ? 'Scorri per i passaggi chiave' : 'Scorri per studiare il capitolo'}{' '}
                    ↑
                  </span>
                </ReaderPage>
              ) : null}
              {near && item.type === 'passage' ? (
                <ReaderPage
                  kicker={`Passaggio ${String(item.index + 1)} di ${String(item.total)}`}
                  rail={
                    <>
                      <RailButton
                        icon="bookmark"
                        label={savedKeys.has(item.key) ? 'Salvato' : 'Salva'}
                        pressed={savedKeys.has(item.key)}
                        onClick={() => {
                          save(item, true);
                        }}
                      />
                      <RailButton
                        icon="ask"
                        label="Chiedi"
                        onClick={() => {
                          ask(item);
                        }}
                      />
                      <RailButton
                        icon="read"
                        label="Pagina"
                        onClick={() => {
                          showPage(item.passage);
                        }}
                      />
                      {readMode ? (
                        <RailButton
                          icon="study"
                          label="Studia"
                          onClick={() => {
                            setSheet({ kind: 'study' });
                          }}
                        />
                      ) : null}
                    </>
                  }
                >
                  <blockquote className="ef-reader-quote" lang={book.language}>
                    «{item.passage.quote}»
                  </blockquote>
                  {passageTranslation(item.passage, book.language, studyLanguage) ? (
                    <p className="ef-reader-translation">
                      {passageTranslation(item.passage, book.language, studyLanguage)}
                    </p>
                  ) : null}
                  <p className="ef-reader-idea">{item.passage.idea[studyLanguage]}</p>
                </ReaderPage>
              ) : null}
              {near && item.type === 'card' ? (
                <CardSlide
                  entry={item.entry}
                  story={storyOf(item.entry.card, studyLanguage)}
                  state={cards[item.key] ?? INITIAL_CARD}
                  saved={savedKeys.has(item.key)}
                  autoMs={0}
                  onGesture={(gesture) => {
                    onGesture(index, gesture);
                  }}
                  onRevealBlank={() => {
                    advance(index, 1);
                  }}
                />
              ) : null}
              {near && item.type === 'quiz' ? (
                <QuizSlide
                  entry={item.entry}
                  language={prefs.quizLanguage}
                  answer={answers[item.key]}
                  showPoints={false}
                  onActions={() => {
                    ask(item);
                  }}
                  onAnswer={(answer, correct) => {
                    onAnswer(item, answer, correct);
                  }}
                />
              ) : null}
              {near && item.type === 'end' ? (
                <ReaderPage kicker="Fine del capitolo">
                  <h2 className="ef-reader-chapter">{chapter.title}</h2>
                  {item.next ? (
                    <>
                      <p className="ef-reader-idea">Prossimo: {item.next.title}</p>
                      <button
                        type="button"
                        className="ef-cta"
                        onClick={() => {
                          if (item.next) openChapter(item.next.position);
                        }}
                      >
                        Capitolo successivo
                      </button>
                    </>
                  ) : (
                    <p className="ef-reader-idea">
                      {book.progress.ready < book.progress.total
                        ? 'Gli altri capitoli arrivano quando Claude Desktop li elabora.'
                        : 'Hai finito il libro.'}
                    </p>
                  )}
                  <Link href={`/library/${bookId}`} className="ef-link">
                    Torna al libro
                  </Link>
                </ReaderPage>
              ) : null}
            </section>
          );
        })}
      </main>
    </>
  );
  const deskContext = desktop && entry ? contextFor(entry) : null;
  const deskPassage = entry?.type === 'passage' ? entry.passage : null;

  return (
    <div
      className={desktop ? 'ef-reader ef-reader-desk' : 'ef-reader'}
      data-panel={desktop ? (panelOpen ? 'open' : 'closed') : undefined}
    >
      {desktop ? (
        <>
          <BookPanel
            book={book}
            position={chapter.position}
            open={panelOpen}
            onToggle={togglePanel}
            onOpenChapter={openChapter}
          />
          <div className="ef-reader-center">{reader}</div>
          <aside className="ef-desk-ask" aria-label="Chiedi e Pagina">
            <div className="ef-seg" role="group" aria-label="Pannello">
              <button
                type="button"
                aria-pressed={deskTab === 'ask'}
                onClick={() => {
                  setDeskTab('ask');
                }}
              >
                Chiedi
              </button>
              <button
                type="button"
                aria-pressed={deskTab === 'page'}
                onClick={() => {
                  setDeskTab('page');
                }}
              >
                Pagina
              </button>
            </div>
            {deskTab === 'page' ? (
              deskPassage ? (
                <PageText
                  caption={pageCaption(chapter.title, deskPassage.page ?? null)}
                  passage={deskPassage}
                  language={book.language}
                />
              ) : (
                <p className="ef-desk-mute">
                  La pagina compare sui passaggi chiave: il paragrafo intero con la citazione
                  evidenziata.
                </p>
              )
            ) : entry && deskContext ? (
              <AskConversation
                key={entry.key}
                context={deskContext}
                language={studyLanguage}
                inputId={READER_ASK_INPUT}
                withoutKey={<NoKeyNote />}
                intro="Fai una domanda su questa schermata: la risposta parte dal testo del libro."
                source="con il testo del libro"
              />
            ) : null}
          </aside>
        </>
      ) : (
        reader
      )}

      {sheet?.kind === 'page' ? (
        <PageSheet
          chapterTitle={chapter.title}
          page={sheet.passage.page ?? null}
          passage={sheet.passage}
          language={book.language}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {sheet?.kind === 'ask' ? (
        <AskConversationSheet
          context={sheet.context}
          subtitle={sheet.subtitle}
          language={studyLanguage}
          withoutKey={<NoKeyNote />}
          intro="Fai una domanda su questo passaggio: la risposta parte dal testo del libro."
          source="con il testo del libro"
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {sheet?.kind === 'study' ? (
        <Sheet
          title="Studia questo libro"
          onClose={() => {
            setSheet(null);
          }}
        >
          <div className="ef-lib-pick">
            <p>
              «Studia» trasforma questo libro in modalità studio, con schede, quiz e ripasso. Claude
              Desktop rielabora tutti i capitoli; il punto di lettura resta.
            </p>
            <button type="button" className="ef-cta" disabled={busy} onClick={() => void study()}>
              {busy ? 'Un momento…' : 'Studia il libro'}
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}

/** Schermata di testo del lettore, con la colonna di pulsanti a destra. */
function ReaderPage({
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
function RailButton({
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
function PageSheet({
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

function pageCaption(chapterTitle: string, page: number | null): string {
  return page === null ? chapterTitle : `${chapterTitle} · p. ${String(page)}`;
}

/**
 * Paragrafo intero del passaggio con la citazione evidenziata.
 *
 * @param props.caption - Capitolo e pagina sopra il testo (il foglio li ha già nel titolo).
 */
function PageText({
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
function NoKeyNote() {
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
