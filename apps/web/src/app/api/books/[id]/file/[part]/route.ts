import { booksDeps } from '@/features/library/api/books-deps';
import { handlePutFilePart } from '@/features/library/api/books-handler';

export const dynamic = 'force-dynamic';

/** `PUT /api/books/:id/file/:part`: una parte da 4 MB del file del libro (sessione, ADR 0027). */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string; part: string }> },
): Promise<Response> {
  const { id, part } = await context.params;
  return handlePutFilePart(request, id, part, booksDeps());
}
