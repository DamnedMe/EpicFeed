import { bookGenerationDeps } from '@/features/library/api/book-generation-deps';
import { handleReportChapterError } from '@/features/library/api/book-generation-handler';

export const dynamic = 'force-dynamic';

/** `POST /api/generation/books/:id/chapters/:position/error`: capitolo non elaborabile (token "genera"). */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; position: string }> },
): Promise<Response> {
  const { id, position } = await context.params;
  return handleReportChapterError(request, id, position, bookGenerationDeps());
}
