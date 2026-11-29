import { booksDeps } from '@/features/library/api/books-deps';
import { handleGetCover, handlePutCover } from '@/features/library/api/books-handler';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** `GET /api/books/:id/cover`: copertina del libro (sessione). */
export async function GET(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return handleGetCover(request, id, booksDeps());
}

/** `PUT /api/books/:id/cover`: salva o sostituisce la copertina (sessione). */
export async function PUT(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return handlePutCover(request, id, booksDeps());
}
