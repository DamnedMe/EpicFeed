import { bookGenerationDeps } from '@/features/library/api/book-generation-deps';
import { handleSaveChapterFeed } from '@/features/library/api/book-generation-handler';

export const dynamic = 'force-dynamic';

/** `PUT /api/generation/books/:id/chapters/:position`: salva il feed del capitolo (token "genera"). */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string; position: string }> },
): Promise<Response> {
  const { id, position } = await context.params;
  return handleSaveChapterFeed(request, id, position, bookGenerationDeps());
}
