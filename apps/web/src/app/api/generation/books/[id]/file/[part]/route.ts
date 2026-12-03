import { bookGenerationDeps } from '@/features/library/api/book-generation-deps';
import { handleGetFilePartForDesktop } from '@/features/library/api/book-generation-handler';

export const dynamic = 'force-dynamic';

/** `GET /api/generation/books/:id/file/:part`: parte del file per `leggi_capitolo` (token "genera", ADR 0027). */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; part: string }> },
): Promise<Response> {
  const { id, part } = await context.params;
  return handleGetFilePartForDesktop(request, id, part, bookGenerationDeps());
}
