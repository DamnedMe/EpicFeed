import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { isGoogleLoginEnabled } from '@/server/auth-providers';
import { getCurrentUser } from '@/server/auth';
import { serverEnv } from '@/server/env';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Accedi' };

/** Avvisi per `?avviso=` (esito di un'azione, non un errore). */
const NOTICES: Record<string, string> = {
  eliminato:
    'Account eliminato: i tuoi dati sono stati cancellati dal server e da questo dispositivo.',
};

/** Messaggi per `?errore=` (dal ritorno dell'email o di Google). */
const ERRORS: Record<string, string> = {
  link: 'Il link non è valido o è scaduto. Richiedilo di nuovo e aprilo nello stesso browser.',
  google: 'Accesso con Google non completato. Riprova, oppure entra con email e password.',
  account:
    'Questo account non è abilitato a EpicFeed. Entra con l’email con cui sei stato invitato.',
};

/** Logo «G» di Google, nei colori del marchio come chiedono le linee guida. */
function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="size-5">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { errore, avviso } = await searchParams;
  const env = serverEnv();
  const [user, google] = await Promise.all([
    getCurrentUser({ verifyWithServer: true }),
    isGoogleLoginEnabled(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
  ]);
  if (user) redirect(user.hasPassword ? '/lessons' : '/login/password');
  const message = typeof errore === 'string' ? ERRORS[errore] : undefined;
  const notice = typeof avviso === 'string' ? NOTICES[avviso] : undefined;

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 px-4">
      <div className="flex flex-col gap-2">
        <p className="font-display text-3xl font-bold tracking-tight">
          Epic<span className="text-accent-text">Feed</span>
        </p>
        <p className="text-sm text-muted">Le tue lezioni Epicode, una scheda alla volta.</p>
      </div>
      {notice && (
        <p role="status" className="text-sm text-text">
          {notice}
        </p>
      )}
      {message && (
        <p role="alert" className="text-sm text-accent-text">
          {message}
        </p>
      )}
      {google && (
        // Un link e non `<Link>`: niente prefetch, che avvierebbe l'accesso da solo.
        <a
          href="/login/google"
          className="glass flex items-center justify-center gap-3 rounded-md px-3 py-2.5 font-medium text-text hover:bg-surface"
        >
          <GoogleMark />
          Continua con Google
        </a>
      )}
      <LoginForm />
      <p className="text-xs text-muted">
        Entrando accetti i{' '}
        <Link href="/terms" className="underline underline-offset-4">
          termini d&apos;uso
        </Link>{' '}
        e l&apos;
        <Link href="/privacy" className="underline underline-offset-4">
          informativa privacy
        </Link>
        .
      </p>
    </main>
  );
}
