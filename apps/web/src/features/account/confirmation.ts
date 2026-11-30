/** Parola da scrivere per confermare la cancellazione dell'account. */
export const DELETE_ACCOUNT_WORD = 'ELIMINA';

/**
 * Dice se lo studente ha scritto la parola di conferma (maiuscole o minuscole,
 * spazi ai lati ignorati).
 *
 * @param text - Testo scritto nel campo di conferma.
 */
export function isDeleteConfirmed(text: string): boolean {
  return text.trim().toUpperCase() === DELETE_ACCOUNT_WORD;
}
