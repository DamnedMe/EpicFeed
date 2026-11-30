import type { Metadata } from 'next';
import { AppNav } from '@/components/app-nav';
import { LibraryApp } from '@/features/library/library-app';
import { requireUser } from '@/server/auth';

export const metadata: Metadata = { title: 'Libri' };
export const dynamic = 'force-dynamic';

/**
 * Tab *Libri* (M7, ADR 0022): la libreria personale di PDF ed EPUB. La pagina
 * verifica solo la sessione; i libri li carica il browser da `/api/books`.
 */
export default async function LibraryPage() {
  await requireUser();
  return (
    <main className="ef-page">
      <LibraryApp />
      <AppNav active="library" />
    </main>
  );
}
