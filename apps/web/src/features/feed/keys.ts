import { optionOrder } from './option-order';
import type { FeedEntry } from './model';
import type { QuizAnswer } from './quiz-slide';

/**
 * Tasti del feed (M3, ampliati in M9 per la modalità desktop): da un tasto
 * premuto all'azione da fare, senza toccare lo stato. Funzione pura, provata
 * senza DOM.
 */

/** Azione chiesta da un tasto. */
export type FeedKeyAction =
  | { readonly type: 'beat'; readonly step: 1 | -1 }
  | { readonly type: 'scroll'; readonly step: 1 | -1 }
  | { readonly type: 'answer'; readonly answer: QuizAnswer }
  | { readonly type: 'save' }
  | { readonly type: 'actions' }
  | { readonly type: 'ask' }
  | { readonly type: 'panel' }
  | { readonly type: 'help' };

/** Elenco dei tasti, per il foglio *Tasti* e la documentazione. */
export const FEED_KEYS: readonly { readonly keys: readonly string[]; readonly label: string }[] = [
  { keys: ['↓', 'J'], label: 'Scheda successiva' },
  { keys: ['↑', 'K'], label: 'Scheda precedente' },
  { keys: ['Spazio', '→'], label: 'Frase successiva, rivela la parola' },
  { keys: ['←'], label: 'Frase precedente' },
  { keys: ['1', '2', '3', '4'], label: 'Rispondi alla domanda' },
  { keys: ['←', '→'], label: 'Falso o vero, nelle domande vero/falso' },
  { keys: ['S'], label: 'Salva la scheda' },
  { keys: ['C'], label: 'Chiedi a Claude' },
  { keys: ['A'], label: 'Altre azioni' },
  { keys: ['['], label: 'Apri o chiudi il pannello della lezione' },
  { keys: ['?'], label: 'Questo elenco' },
];

/**
 * Azione di un tasto sull'elemento visibile.
 *
 * @param key - `KeyboardEvent.key`.
 * @param entry - Scheda o domanda visibile.
 * @param answered - `true` se la domanda ha già una risposta.
 * @param desktop - `true` nel layout desktop (pannelli e tasti in più).
 * @returns L'azione, oppure `null` se il tasto non fa niente.
 */
export function feedKeyAction(
  key: string,
  entry: FeedEntry,
  answered: boolean,
  desktop: boolean,
): FeedKeyAction | null {
  const name = key.toLowerCase();
  if (entry.type === 'quiz' && !answered) {
    const quiz = entry.quiz;
    if (quiz.kind === 'multiple_choice' && /^[1-9]$/.test(name)) {
      // Il numero è la posizione sullo schermo: le opzioni sono mescolate (`optionOrder`).
      const index = optionOrder(entry.key, quiz.options.it.length)[Number(name) - 1];
      return index === undefined ? null : { type: 'answer', answer: index };
    }
    if (quiz.kind === 'true_false' && (name === 'arrowright' || name === 'arrowleft')) {
      return { type: 'answer', answer: name === 'arrowright' };
    }
  }
  switch (name) {
    case 'arrowright':
    case ' ':
      return { type: 'beat', step: 1 };
    case 'arrowleft':
      return { type: 'beat', step: -1 };
    case 'arrowdown':
    case 'pagedown':
    case 'j':
      return { type: 'scroll', step: 1 };
    case 'arrowup':
    case 'pageup':
    case 'k':
      return { type: 'scroll', step: -1 };
    case 's':
      return entry.type === 'card' ? { type: 'save' } : null;
    case 'a':
      return { type: 'actions' };
    case 'c':
      return { type: 'ask' };
    case '[':
      return desktop ? { type: 'panel' } : null;
    case '?':
      return { type: 'help' };
    default:
      return null;
  }
}
