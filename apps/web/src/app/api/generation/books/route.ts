import { bookGenerationDeps } from '@/features/library/api/book-generation-deps';
import {
  handleCreateBookFromDesktop,
  handleListBooksToProcess,
} from '@/features/library/api/book-generation-handler';

export const dynamic = 'force-dynamic';

/** `GET /api/generation/books`: libri con capitoli da elaborare (token "genera"). */
export async function GET(request: Request): Promise<Response> {
  return handleListBooksToProcess(request, bookGenerationDeps());
}

/** `POST /api/generation/books`: crea un libro letto sul PC (token "genera"). */
export async function POST(request: Request): Promise<Response> {
  return handleCreateBookFromDesktop(request, bookGenerationDeps());
}
