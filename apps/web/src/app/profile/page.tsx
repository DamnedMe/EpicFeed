import type { Metadata } from 'next';
import Link from 'next/link';
import { AppNav } from '@/components/app-nav';
import { CheckUpdates } from '@/features/app-update/check-updates';
import { DeleteAccount } from '@/features/account/delete-account';
import { signOut } from '@/app/login/actions';
import { readAppearance } from '@/server/appearance';
import { requireUser } from '@/server/auth';
import { ProfilePanel } from './profile-panel';

export const metadata: Metadata = { title: 'Io' };
export const dynamic = 'force-dynamic';

/**
 * Sezione *Io* (ADR 0015, punto 7): aspetto, preferenze di studio, schede
 * salvate, totali e collegamenti a lezioni, estensione e Claude Desktop.
 */
export default async function ProfilePage() {
  const user = await requireUser();
  const appearance = await readAppearance();
  return (
    <main className="ef-page">
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="font-display text-3xl font-bold tracking-tight">Io</h1>
        <span className="truncate font-mono text-xs text-muted">{user.email}</span>
      </header>
      <div className="ef-panel">
        <CheckUpdates />
      </div>
      <ProfilePanel theme={appearance['data-theme']} accent={appearance['data-accent']} />
      <section className="ef-section" aria-labelledby="profile-account">
        <h2 id="profile-account">Account</h2>
        <div className="ef-panel">
          <Link className="ef-row-link" href="/terms">
            Termini d&apos;uso
            <small>→</small>
          </Link>
          <Link className="ef-row-link" href="/privacy">
            Informativa privacy
            <small>→</small>
          </Link>
          <DeleteAccount />
          <form action={signOut} className="ef-row-form">
            <button type="submit" className="ef-row-link ef-accent-row">
              Esci da EpicFeed
              <small>↪</small>
            </button>
          </form>
        </div>
      </section>
      <AppNav active="profile" />
    </main>
  );
}
