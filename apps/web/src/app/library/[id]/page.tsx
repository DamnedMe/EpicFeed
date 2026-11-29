import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import * as z from 'zod';
import { BottomNav } from '@/components/bottom-nav';
import { BookDetailView } from '@/features/library/book-detail';
import { requireUser } from '@/server/auth';

export const metadata: Metadata = { title: 'Libro' };
export const dynamic = 'force-dynamic';

/** Scheda di un libro (M7, ADR 0022): capitoli, modalità, copertina e cancellazione. */
export default async function BookPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const bookId = z.uuid().safeParse(id);
  if (!bookId.success) notFound();
  return (
    <div className="ef-page">
      <BookDetailView bookId={bookId.data.toLowerCase()} />
      <BottomNav active="library" />
    </div>
  );
}
