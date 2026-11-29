/**
 * Pagine del banco di prova, condivise dagli ingressi del browser e dal
 * prerender (`prerender.tsx`): come Next.js, la pagina arriva già disegnata
 * dal server e il browser la idrata.
 */
import { ProfilePanel } from '@/app/profile/profile-panel';
import { BottomNav } from '@/components/bottom-nav';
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
    <div className="ef-page">
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="font-display text-3xl font-bold tracking-tight">Io</h1>
        <span className="truncate font-mono text-xs text-muted">studente@example.com</span>
      </header>
      <ProfilePanel theme="dark" accent="racing-red" />
      <BottomNav active="profile" />
    </div>
  );
}

/** *Io › Assistente*: la chiave API dello studente. */
export function AssistantPage() {
  return (
    <div className="ef-page">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl font-bold tracking-tight">Assistente</h1>
      </header>
      <AssistantSettingsPanel />
      <BottomNav active="profile" />
    </div>
  );
}

/** Tab *Libri*, come `src/app/library/page.tsx`. */
export function LibraryPage() {
  return (
    <div className="ef-page">
      <LibraryApp />
      <BottomNav active="library" />
    </div>
  );
}

/** Scheda di un libro, come `src/app/library/[id]/page.tsx`. */
export function BookPage({ bookId }: { bookId: string }) {
  return (
    <div className="ef-page">
      <BookDetailView bookId={bookId} />
      <BottomNav active="library" />
    </div>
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
      <BottomNav active="library" />
    </div>
  );
}
