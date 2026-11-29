import { booksDeps } from '@/features/library/api/books-deps';
import {
  handleDeleteBook,
  handleGetBook,
  handleUpdateBook,
} from '@/features/library/api/books-handler';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** `GET /api/books/:id`: scheda del libro con i capitoli (sessione). */
export async function GET(_request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return handleGetBook(id, booksDeps());
}

/** `PATCH /api/books/:id`: modifica titolo, capitoli, lunghezza o modalità (sessione). */
export async function PATCH(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return handleUpdateBook(request, id, booksDeps());
}

/** `DELETE /api/books/:id`: cancella il libro (sessione). */
export async function DELETE(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  return handleDeleteBook(request, id, booksDeps());
}
