/**
 * Ordine del feed e punteggio delle sessioni di studio (ADR 0015, punti 2 e 4).
 *
 * Regole pure: la web app le applica ai feed della materia scaricati. Punti e
 * serie restano sul dispositivo (ADR 0003).
 */

/** Lezione come serve all'ordine del feed: schede e domande con i loro concetti. */
export interface SequenceLessonInput {
  readonly lessonId: string;
  readonly cards: readonly { readonly id: string; readonly conceptKeys: readonly string[] }[];
  readonly quiz: readonly { readonly conceptKey: string; readonly cardId?: string | undefined }[];
}

/** Posizione di una domanda nel suo gruppo (per mostrare "1 di 3"). */
export interface QuizBatchPosition {
  /** Posizione nel gruppo, da 1. */
  readonly position: number;
  /** Domande nel gruppo. */
  readonly size: number;
}

/** Elemento del feed: una scheda o una domanda di una lezione, per indice. */
export type SequenceItem =
  | { readonly type: 'card'; readonly lessonId: string; readonly index: number }
  | {
      readonly type: 'quiz';
      readonly lessonId: string;
      readonly index: number;
      readonly batch: QuizBatchPosition;
    };

/** Ogni quante schede arriva un gruppo di domande della stessa lezione. */
export const QUIZ_EVERY = 3;

/** Quante domande, al massimo, in ogni gruppo. */
export const QUIZ_BATCH = 3;

/**
 * Indice della scheda dopo la quale una domanda si può fare: la scheda che
 * spiega la risposta (`cardId`); nei feed che non la indicano, l'ultima
 * scheda del suo concetto, così la domanda non anticipa una spiegazione.
 *
 * @param quiz - Domanda.
 * @param cards - Schede della lezione.
 * @returns L'indice della scheda, o `null` se nessuna scheda tratta la domanda.
 */
export function quizReadyAt(
  quiz: SequenceLessonInput['quiz'][number],
  cards: SequenceLessonInput['cards'],
): number | null {
  if (quiz.cardId !== undefined) {
    const index = cards.findIndex((card) => card.id === quiz.cardId);
    if (index >= 0) return index;
  }
  for (let index = cards.length - 1; index >= 0; index -= 1) {
    if (cards[index]?.conceptKeys.includes(quiz.conceptKey)) return index;
  }
  return null;
}

/**
 * Costruisce il feed della materia **in ordine** (capitolo, poi lezione, come
 * sul portale): le schede di ogni lezione e, dopo ogni {@link QUIZ_EVERY}
 * schede, un gruppo di al massimo {@link QUIZ_BATCH} domande della stessa
 * lezione. Una domanda entra solo dopo la scheda che ne spiega la risposta
 * ({@link quizReadyAt}): prima quelle sbloccate dalle ultime schede, poi le
 * altre rimaste indietro. Alla fine della lezione arrivano, a gruppi, tutte
 * le domande rimaste. Le domande che nessuna scheda spiega non entrano nel
 * feed: vanno nel ripasso.
 *
 * @param lessons - Lezioni con un feed, nell'ordine della materia.
 * @returns Gli elementi del feed in ordine.
 */
export function buildStudySequence(lessons: readonly SequenceLessonInput[]): SequenceItem[] {
  const items: SequenceItem[] = [];
  for (const lesson of lessons) {
    const readyAt = lesson.quiz.map((quiz) => quizReadyAt(quiz, lesson.cards));
    const used = new Set<number>();
    let lastAsk = -1;
    const pushBatch = (batch: readonly number[]) => {
      batch.forEach((index, position) => {
        used.add(index);
        items.push({
          type: 'quiz',
          lessonId: lesson.lessonId,
          index,
          batch: { position: position + 1, size: batch.length },
        });
      });
    };
    /** Domande sbloccate fino alla scheda `cardIndex`: prima le nuove, poi le arretrate. */
    const ready = (cardIndex: number): number[] => {
      const fresh: number[] = [];
      const older: number[] = [];
      readyAt.forEach((at, index) => {
        if (at === null || at > cardIndex || used.has(index)) return;
        (at > lastAsk ? fresh : older).push(index);
      });
      return [...fresh, ...older];
    };

    lesson.cards.forEach((_, index) => {
      items.push({ type: 'card', lessonId: lesson.lessonId, index });
      const isLast = index === lesson.cards.length - 1;
      if ((index + 1) % QUIZ_EVERY !== 0 && !isLast) return;
      let pending = ready(index);
      if (isLast) {
        while (pending.length > 0) {
          pushBatch(pending.slice(0, QUIZ_BATCH));
          pending = pending.slice(QUIZ_BATCH);
        }
      } else if (pending.length > 0) {
        pushBatch(pending.slice(0, QUIZ_BATCH));
      }
      lastAsk = index;
    });
  }
  return items;
}

/** Punti di una sessione. */
export const POINTS = {
  /** Parola da indovinare scoperta. */
  blank: 2,
  /** Risposta giusta. */
  answer: 10,
  /** Bonus per ogni risposta giusta di fila oltre la prima. */
  streakStep: 2,
  /** Tetto del bonus di serie. */
  streakMax: 8,
} as const;

/**
 * Punti di una risposta giusta, con il bonus di serie.
 *
 * @param streak - Risposte giuste di fila, contando questa (1 per la prima).
 * @returns I punti guadagnati.
 */
export function answerPoints(streak: number): number {
  const bonus = Math.min(POINTS.streakMax, Math.max(0, streak - 1) * POINTS.streakStep);
  return POINTS.answer + bonus;
}

/** Durate di sessione tra cui scegliere in *Io*, in minuti. */
export const SESSION_MINUTES = [5, 10, 15, 20, 25, 30] as const;

/** Durata di una sessione di studio, in minuti. */
export type SessionMinutes = (typeof SESSION_MINUTES)[number];

/** Durata predefinita: un blocco di studio da 20 minuti, alla pomodoro (ADR 0026). */
export const DEFAULT_SESSION_MINUTES: SessionMinutes = 20;

/**
 * Durata della sessione in millisecondi. Un valore fuori elenco (preferenza
 * vecchia o alterata) torna alla durata predefinita.
 *
 * @param minutes - Durata scelta in *Io*.
 * @returns La durata in millisecondi.
 */
export function sessionMs(minutes: number): number {
  const valid = (SESSION_MINUTES as readonly number[]).includes(minutes);
  return (valid ? minutes : DEFAULT_SESSION_MINUTES) * 60 * 1000;
}
