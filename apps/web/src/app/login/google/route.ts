import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '@/server/supabase';

export const dynamic = 'force-dynamic';

/**
 * Avvia *Continua con Google* (M8, ADR 0007): chiede a Supabase l'indirizzo
 * della schermata di Google (flusso PKCE, il verificatore resta in un cookie
 * di questo browser) e ci porta lo studente. Al ritorno `/login/callback`
 * apre la sessione e controlla l'elenco delle email ammesse.
 *
 * È un link e non un form: la CSP (`form-action 'self'`) bloccherebbe il
 * redirect verso Google dopo l'invio di un form.
 *
 * @param request - Richiesta della pagina di accesso.
 * @returns Un redirect verso Google, oppure di nuovo all'accesso con l'errore.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const origin = request.nextUrl.origin;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${origin}/login/callback`,
      skipBrowserRedirect: true,
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error || !data.url) return NextResponse.redirect(new URL('/login?errore=google', origin));
  return NextResponse.redirect(data.url);
}
