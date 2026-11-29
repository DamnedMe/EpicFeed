import { booksDeps } from '@/features/library/api/books-deps';
import { handleGetChapterFeed } from '@/features/library/api/books-handler';

export const dynamic = 'force-dynamic';

/** `GET /api/books/:id/chapters/:position`: feed di un capitolo pronto (sessione). */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; position: string }> },
): Promise<Response> {
  const { id, position } = await context.params;
  return handleGetChapterFeed(id, position, booksDeps());
}
