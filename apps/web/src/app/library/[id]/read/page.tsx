import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import * as z from 'zod';
import { BottomNav } from '@/components/bottom-nav';
import { BookReader } from '@/features/library/book-reader';
import { requireUser } from '@/server/auth';

export const metadata: Metadata = { title: 'Lettura' };
export const dynamic = 'force-dynamic';

const chapterParam = z.coerce.number().int().min(0).max(199);

/** Lettore di un libro (M7, ADR 0022); `?c=` apre un capitolo preciso. */
export default async function BookReadPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ c?: string | string[] }>;
}) {
  await requireUser();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const bookId = z.uuid().safeParse(id);
  if (!bookId.success) notFound();
  const chapter = typeof query.c === 'string' ? chapterParam.safeParse(query.c) : null;
  return (
    <div className="ef-app">
      <BookReader
        bookId={bookId.data.toLowerCase()}
        requestedChapter={chapter?.success ? chapter.data : null}
      />
      <BottomNav active="library" />
    </div>
  );
}
