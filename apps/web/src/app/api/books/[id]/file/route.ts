import { booksDeps } from '@/features/library/api/books-deps';
import { handleCompleteFile } from '@/features/library/api/books-handler';

export const dynamic = 'force-dynamic';

/** `POST /api/books/:id/file`: chiude il caricamento del file del libro (sessione, ADR 0027). */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handleCompleteFile(request, id, booksDeps());
}
