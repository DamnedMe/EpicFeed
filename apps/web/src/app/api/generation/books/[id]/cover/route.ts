import { bookGenerationDeps } from '@/features/library/api/book-generation-deps';
import { handlePutCoverFromDesktop } from '@/features/library/api/book-generation-handler';

export const dynamic = 'force-dynamic';

/** `PUT /api/generation/books/:id/cover`: copertina inviata da `importa_libro` (token "genera"). */
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  return handlePutCoverFromDesktop(request, id, bookGenerationDeps());
}
