import { booksDeps } from '@/features/library/api/books-deps';
import { handleCreateBook, handleListBooks } from '@/features/library/api/books-handler';

export const dynamic = 'force-dynamic';

/** `GET /api/books`: la libreria dello studente (sessione). */
export async function GET(): Promise<Response> {
  return handleListBooks(booksDeps());
}

/** `POST /api/books`: aggiunge un libro dal foglio *Nuovo libro* (sessione). */
export async function POST(request: Request): Promise<Response> {
  return handleCreateBook(request, booksDeps());
}
