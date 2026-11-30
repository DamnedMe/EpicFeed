import type { StudyLanguage } from '@epicfeed/feed';

/**
 * Testi dentro la scheda, nella lingua della scheda: chi studia in inglese
 * per l'esame legge anche gli inviti in inglese. Il resto dell'app è in
 * italiano. Gli inviti hanno due forme: per il tocco e, in modalità desktop
 * (M9), per la tastiera (`keys`); il CSS mostra quella giusta.
 */
export const CARD_COPY = {
  it: {
    from: { summary: 'dal video', reading: 'dalla lettura', slides: 'dalle slide' },
    kinds: { concept: '', steps: 'passo passo', comparison: 'confronto', code: 'codice' },
    tapToContinue: 'tocca a destra per continuare',
    gestures: 'Doppio tocco: salva · Tieni premuto: azioni',
    tapBlank: 'Ricordi la parola? Tocca per scoprirla',
    saved: 'salvata',
    corrected: 'corretta da te',
    check: 'Verifica rapida',
    question: 'Domanda',
    trueFalse: 'Vero o falso?',
    true: 'Vero',
    false: 'Falso',
    swipe: 'Swipe a destra per Vero, a sinistra per Falso',
    right: 'Giusto!',
    wrong: 'Quasi.',
    correct: 'giusta',
    yours: 'la tua',
    nextCard: 'Scorri in su per continuare',
    minute: 'minuto',
    keys: {
      continue: 'Spazio per continuare',
      gestures: 'S: salva · A: azioni · C: chiedi',
      blank: 'Ricordi la parola? Spazio per scoprirla',
      swipe: '→ per Vero, ← per Falso',
      next: '↓ per la prossima',
    },
  },
  en: {
    from: { summary: 'from the video', reading: 'from the reading', slides: 'from the slides' },
    kinds: { concept: '', steps: 'step by step', comparison: 'comparison', code: 'code' },
    tapToContinue: 'tap on the right to continue',
    gestures: 'Double tap: save · Long press: actions',
    tapBlank: 'Remember the word? Tap to reveal it',
    saved: 'saved',
    corrected: 'fixed by you',
    check: 'Quick check',
    question: 'Question',
    trueFalse: 'True or false?',
    true: 'True',
    false: 'False',
    swipe: 'Swipe right for True, left for False',
    right: 'Correct!',
    wrong: 'Almost.',
    correct: 'correct',
    yours: 'yours',
    nextCard: 'Swipe up to continue',
    minute: 'minute',
    keys: {
      continue: 'Space to continue',
      gestures: 'S: save · A: actions · C: ask',
      blank: 'Remember the word? Space to reveal it',
      swipe: '→ for True, ← for False',
      next: '↓ for the next one',
    },
  },
} as const satisfies Record<StudyLanguage, unknown>;

/** Codice BCP 47 per la sintesi vocale. */
export const SPEECH_LANG: Record<StudyLanguage, string> = { it: 'it-IT', en: 'en-GB' };
