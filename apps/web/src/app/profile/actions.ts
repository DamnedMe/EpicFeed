'use server';

import { cookies } from 'next/headers';
import { isAccentName, isThemePreference } from '@epicfeed/ui';
import { DELETE_ACCOUNT_WORD, isDeleteConfirmed } from '@/features/account/confirmation';
import { APPEARANCE_COOKIES } from '@/server/appearance';
import { getCurrentUser } from '@/server/auth';
import { getServices } from '@/server/container';
import { createSupabaseServerClient } from '@/server/supabase';

const ONE_YEAR = 60 * 60 * 24 * 365;

/**
 * Salva tema o accento in un cookie (sezione *Io*, ADR 0015 punto 7). Non è
 * un dato personale sensibile: resta sul dispositivo come le altre
 * preferenze, ma in un cookie perché il server lo usi già al primo render.
 *
 * @param kind - `theme` o `accent`.
 * @param value - Valore scelto; i valori non validi vengono ignorati.
 */
export async function saveAppearance(kind: 'theme' | 'accent', value: string): Promise<void> {
  const valid = kind === 'theme' ? isThemePreference(value) : isAccentName(value);
  if (!valid) return;
  const store = await cookies();
  store.set(APPEARANCE_COOKIES[kind], value, {
    maxAge: ONE_YEAR,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    path: '/',
  });
}

/** Esito della cancellazione dell'account. */
export type DeleteAccountResult =
  { readonly ok: true } | { readonly ok: false; readonly error: string };

/**
 * Cancella l'account (sezione *Io*, informativa privacy): verifica la sessione
 * con Supabase, controlla la parola di conferma, toglie l'utente e in cascata
 * tutti i suoi dati sul server, poi chiude la sessione e i cookie dell'aspetto.
 * I dati sul dispositivo li cancella il browser subito dopo.
 *
 * @param confirmation - Parola scritta dallo studente: deve essere `ELIMINA`.
 * @returns L'esito, da mostrare nella pagina.
 */
export async function deleteAccount(confirmation: string): Promise<DeleteAccountResult> {
  const user = await getCurrentUser({ verifyWithServer: true });
  if (!user) return { ok: false, error: 'Sessione scaduta: accedi di nuovo e riprova.' };
  if (!isDeleteConfirmed(confirmation)) {
    return { ok: false, error: `Scrivi ${DELETE_ACCOUNT_WORD} per confermare.` };
  }
  try {
    await getServices().accountDeletion.delete(user.id);
  } catch {
    return { ok: false, error: 'Non è stato possibile eliminare l’account. Riprova tra poco.' };
  }
  const supabase = await createSupabaseServerClient();
  // L'utente non esiste più: basta togliere i cookie della sessione da questo browser.
  await supabase.auth.signOut({ scope: 'local' });
  const store = await cookies();
  for (const name of Object.values(APPEARANCE_COOKIES)) store.delete(name);
  return { ok: true };
}
