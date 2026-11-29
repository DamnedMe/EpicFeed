'use client';

import type { BookSummary, LibraryFilter } from '@epicfeed/library';
import { filterBooks } from '@epicfeed/library';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocalValue } from '../feed/local-state';
import { Icon } from '../feed/icons';
import { BookCover } from './book-cover';
import type { LibraryResult } from './library-client';
import { coverUrl, listBooks } from './library-client';
import { PROCESS_PROMPT, booksWaiting, fileDetail, progressCaption } from './library-view';
import { NewBookSheet } from './new-book-sheet';
import { lastRead, readPercent, readingPositions } from './reading-state';

const FILTERS: readonly { value: LibraryFilter; label: string }[] = [
  { value: 'all', label: 'Tutti' },
  { value: 'study', label: 'Studio' },
  { value: 'read', label: 'Lettura' },
];

type State =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'ready'; readonly books: readonly BookSummary[] };

/** Stato della pagina dall'esito della chiamata. */
function toState(result: LibraryResult<BookSummary[]>): State {
  return result.status === 'ok'
    ? { kind: 'ready', books: result.value }
    : { kind: 'failed', message: result.message };
}

/**
 * Tab *Libri* (M7, ADR 0022): la libreria personale con i filtri Tutti,
 * Studio e Lettura, le copertine, l'avanzamento dell'elaborazione e il foglio
 * *Nuovo libro*.
 */
export function LibraryApp() {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [adding, setAdding] = useState(false);
  const positions = useLocalValue(readingPositions);

  const load = useCallback(async () => {
    setState(toState(await listBooks()));
  }, []);

  useEffect(() => {
    let active = true;
    void listBooks().then((result) => {
      if (active) setState(toState(result));
    });
    return () => {
      active = false;
    };
  }, []);

  const books = state.kind === 'ready' ? filterBooks(state.books, filter) : [];
  const waiting = state.kind === 'ready' ? booksWaiting(state.books) : 0;
  const continueWith = useMemo(() => {
    if (state.kind !== 'ready') return null;
    const last = lastRead(positions, new Set(state.books.map((book) => book.id)));
    const book = last ? state.books.find((item) => item.id === last.bookId) : undefined;
    return last && book ? { book, position: last.position } : null;
  }, [state, positions]);

  /** Riga sotto la copertina: quanto si è letto, oppure l'elaborazione. */
  const caption = (book: BookSummary) => {
    const percent = readPercent(positions[book.id], book.progress.total);
    return percent > 0 && book.progress.ready === book.progress.total
      ? `${String(percent)}% letto`
      : progressCaption(book.progress);
  };

  return (
    <>
      <header className="ef-lib-top">
        <div>
          <p className="ef-kicker">La tua libreria</p>
          <h1 className="font-display text-3xl font-bold tracking-tight">Libri</h1>
        </div>
        <button
          type="button"
          className="ef-lib-add"
          aria-label="Nuovo libro"
          onClick={() => {
            setAdding(true);
          }}
        >
          <Icon name="plus" />
        </button>
      </header>

      <div className="ef-lib-filters" role="group" aria-label="Filtro">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={filter === option.value}
            onClick={() => {
              setFilter(option.value);
            }}
          >
            {option.label}
          </button>
        ))}
      </div>

      {continueWith ? (
        <Link href={`/library/${continueWith.book.id}/read`} className="ef-lib-continue glass">
          <BookCover
            title={continueWith.book.title}
            format={continueWith.book.format}
            src={coverUrl(continueWith.book)}
            size="mini"
          />
          <span>
            <small>Continua · {continueWith.book.mode === 'study' ? 'Studio' : 'Lettura'}</small>
            <strong>{continueWith.book.title}</strong>
          </span>
          <em>cap. {continueWith.position.chapter + 1}</em>
        </Link>
      ) : null}

      {waiting > 0 ? (
        <div className="ef-lib-banner glass">
          <strong>
            {waiting === 1 ? 'Un libro aspetta' : `${String(waiting)} libri aspettano`} Claude
            Desktop
          </strong>
          <span>Sul PC, in Claude Desktop, scrivi «{PROCESS_PROMPT}».</span>
        </div>
      ) : null}

      {state.kind === 'loading' ? (
        <p className="ef-lib-reading" role="status">
          Carico i tuoi libri…
        </p>
      ) : null}
      {state.kind === 'failed' ? (
        <div className="ef-lib-pick">
          <p className="ef-lib-problem" role="alert">
            {state.message}
          </p>
          <button type="button" className="ef-link" onClick={() => void load()}>
            Riprova
          </button>
        </div>
      ) : null}
      {state.kind === 'ready' && state.books.length === 0 ? (
        <div className="ef-lib-empty glass">
          <p>
            Nessun libro ancora. Aggiungi un PDF o un EPUB: scegli se studiarlo o solo leggerlo e
            Claude Desktop lo trasforma in un feed, un capitolo alla volta.
          </p>
          <button
            type="button"
            className="ef-cta"
            onClick={() => {
              setAdding(true);
            }}
          >
            Aggiungi un libro
          </button>
        </div>
      ) : null}
      {state.kind === 'ready' && state.books.length > 0 && books.length === 0 ? (
        <p className="ef-lib-reading">Nessun libro in questa sezione.</p>
      ) : null}

      {books.length > 0 ? (
        <ul className="ef-lib-grid">
          {books.map((book) => (
            <li key={book.id}>
              <Link href={`/library/${book.id}`} className="ef-lib-tile">
                <BookCover
                  title={book.title}
                  format={book.format}
                  src={coverUrl(book)}
                  detail={fileDetail(book)}
                  badge={book.mode === 'study' ? 'studio' : 'lettura'}
                />
                <span className="ef-lib-name">{book.title}</span>
                <span className="ef-lib-meta">{caption(book)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {adding ? (
        <NewBookSheet
          onClose={() => {
            setAdding(false);
          }}
          onCreated={(bookId) => {
            setAdding(false);
            router.push(`/library/${bookId}`);
          }}
        />
      ) : null}
    </>
  );
}
