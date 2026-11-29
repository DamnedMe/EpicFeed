import { bookGenerationDeps } from '@/features/library/api/book-generation-deps';
import { handleGetBookForDesktop } from '@/features/library/api/book-generation-handler';

export const dynamic = 'force-dynamic';

/** `GET /api/generation/books/:id`: scheda del libro con i capitoli (token "genera"). */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handleGetBookForDesktop(request, id, bookGenerationDeps());
}
