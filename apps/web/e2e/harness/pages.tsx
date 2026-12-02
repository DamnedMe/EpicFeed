/**
 * Pagine del banco di prova, condivise dagli ingressi del browser e dal
 * prerender (`prerender.tsx`): come Next.js, la pagina arriva già disegnata
 * dal server e il browser la idrata.
 */
import { ProfilePanel } from '@/app/profile/profile-panel';
import { AppNav } from '@/components/app-nav';
import { CheckUpdates } from '@/features/app-update/check-updates';
import { DeleteAccount } from '@/features/account/delete-account';
import { AssistantSettingsPanel } from '@/features/assistant/assistant-settings';
import { FeedApp } from '@/features/feed/feed-app';
import { BookDetailView } from '@/features/library/book-detail';
import { BookReader } from '@/features/library/book-reader';
import { LibraryApp } from '@/features/library/library-app';
import type { SubjectFeed } from '@/features/feed/model';
import { ReviewApp } from '@/features/review/review-app';

export const ACCOUNT = '0a0a0a0a-0000-4000-8000-00000000000a';

/** Feed, con la prima lezione disegnata sul server se non c'è una copia. */
export function FeedPage({ preview }: { preview: SubjectFeed | null }) {
  return <FeedApp account={ACCOUNT} preview={preview} />;
}

/** Tab Ripasso (lo stesso nonce della CSP del banco, per gli stili dell'editor). */
export function ReviewPage({ syncKey }: { syncKey: boolean }) {
  return <ReviewApp account={ACCOUNT} nonce="e2e-nonce" syncKey={syncKey} />;
}

/** Pagina *Io* con i dati che metterebbe il server. */
export function ProfilePage() {
  return (
    <main className="ef-page">
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="font-display text-3xl font-bold tracking-tight">Io</h1>
        <span className="truncate font-mono text-xs text-muted">studente@example.com</span>
      </header>
      <div className="ef-panel">
        <CheckUpdates />
      </div>
      <ProfilePanel theme="dark" accent="electric-violet" />
      <section className="ef-section" aria-labelledby="profile-account">
        <h2 id="profile-account">Account</h2>
        <div className="ef-panel">
          <DeleteAccount />
          {/* Come nella pagina vera, senza l'azione del server. */}
          <form className="ef-row-form">
            <button type="button" className="ef-row-link ef-accent-row">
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

/** *Io › Assistente*: la chiave API dello studente. */
export function AssistantPage() {
  return (
    <main className="ef-page">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl font-bold tracking-tight">Assistente</h1>
      </header>
      <AssistantSettingsPanel />
      <AppNav active="profile" />
    </main>
  );
}

/** Tab *Libri*, come `src/app/library/page.tsx`. */
export function LibraryPage() {
  return (
    <main className="ef-page">
      <LibraryApp />
      <AppNav active="library" />
    </main>
  );
}

/** Scheda di un libro, come `src/app/library/[id]/page.tsx`. */
export function BookPage({ bookId }: { bookId: string }) {
  return (
    <main className="ef-page">
      <BookDetailView bookId={bookId} />
      <AppNav active="library" />
    </main>
  );
}

/** Lettore di un libro, come `src/app/library/[id]/read/page.tsx`. */
export function ReaderPage({
  bookId,
  requestedChapter,
}: {
  bookId: string;
  requestedChapter: number | null;
}) {
  return (
    <div className="ef-app">
      <BookReader bookId={bookId} requestedChapter={requestedChapter} />
      <AppNav active="library" />
    </div>
  );
}
