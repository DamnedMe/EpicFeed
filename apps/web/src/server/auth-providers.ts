import * as z from 'zod';

/**
 * Fornitori di accesso attivi su Supabase (M8, ADR 0007). *Continua con
 * Google* compare solo quando il fornitore è configurato nel progetto
 * Supabase, così il pulsante non porta mai a un errore e non serve nessuna
 * variabile d'ambiente in più.
 */

const settingsSchema = z.object({
  external: z.object({ google: z.boolean().optional() }).partial().optional(),
});

/**
 * Legge dalla risposta di `GET /auth/v1/settings` se Google è attivo.
 *
 * @param body - Corpo JSON della risposta.
 * @returns `true` solo se Supabase dice che Google è attivo.
 */
export function googleEnabledFromSettings(body: unknown): boolean {
  const parsed = settingsSchema.safeParse(body);
  return parsed.success && parsed.data.external?.google === true;
}

/**
 * Chiede a Supabase se l'accesso con Google è attivo. La risposta resta in
 * cache dieci minuti e un errore, o una risposta lenta, nasconde il pulsante:
 * la pagina di accesso non aspetta mai Supabase più di un attimo.
 *
 * @param supabaseUrl - URL del progetto Supabase.
 * @param publishableKey - Chiave pubblicabile.
 * @param fetchFn - `fetch` (sostituibile nei test).
 * @returns `true` se il pulsante va mostrato.
 */
export async function isGoogleLoginEnabled(
  supabaseUrl: string,
  publishableKey: string,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const response = await fetchFn(new URL('/auth/v1/settings', supabaseUrl), {
      headers: { apikey: publishableKey },
      signal: AbortSignal.timeout(1500),
      next: { revalidate: 600 },
    });
    if (!response.ok) return false;
    return googleEnabledFromSettings(await response.json());
  } catch {
    return false;
  }
}
