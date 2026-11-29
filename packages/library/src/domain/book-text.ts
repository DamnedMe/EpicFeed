/**
 * Regole comuni ai file dei libri, usate sul PC (server MCP) e nel browser
 * (foglio *Nuovo libro*): capitoli di un PDF dai segnalibri e lingua del testo.
 */
import type { ChapterDraft } from './book.js';
import { BOOK_LIMITS } from './book.js';

/**
 * Capitoli dai segnalibri: ognuno va dalla sua pagina alla pagina prima del
 * successivo (o alla stessa, se il successivo comincia a metà pagina); le
 * pagine prima del primo segnalibro restano fuori.
 *
 * @param outline - Segnalibri in ordine di pagina.
 * @param pageCount - Pagine del PDF.
 * @returns I capitoli, tutti inclusi.
 */
export function chaptersFromOutline(
  outline: readonly { title: string; page: number }[],
  pageCount: number,
): ChapterDraft[] {
  return outline.slice(0, BOOK_LIMITS.chapters).map((entry, position) => {
    const next = outline[position + 1]?.page;
    return {
      position,
      title: entry.title,
      pageStart: entry.page,
      pageEnd: next === undefined ? pageCount : Math.max(entry.page, next - 1),
      included: true,
    };
  });
}

/** Parole frequenti per riconoscere la lingua di un testo. */
const STOPWORDS: Record<string, readonly string[]> = {
  it: ['il', 'della', 'che', 'per', 'una', 'sono', 'non', 'nel', 'con', 'gli', 'del', 'come'],
  en: ['the', 'and', 'of', 'to', 'is', 'that', 'with', 'for', 'are', 'this', 'from', 'which'],
  es: ['el', 'los', 'que', 'por', 'una', 'las', 'del', 'con', 'para', 'es', 'como', 'pero'],
  fr: ['le', 'les', 'des', 'est', 'une', 'que', 'pour', 'dans', 'qui', 'pas', 'sur', 'avec'],
  de: ['der', 'die', 'und', 'das', 'ist', 'nicht', 'mit', 'den', 'ein', 'zu', 'von', 'auch'],
};

/**
 * Indovina la lingua di un testo contando le parole più frequenti.
 *
 * @param text - Campione del libro.
 * @returns Il codice ISO 639-1; `en` se non si capisce.
 */
export function guessLanguage(text: string): string {
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  let best = 'en';
  let bestScore = 0;
  for (const [language, list] of Object.entries(STOPWORDS)) {
    const set = new Set(list);
    const score = words.filter((word) => set.has(word)).length;
    if (score > bestScore) {
      best = language;
      bestScore = score;
    }
  }
  return best;
}
