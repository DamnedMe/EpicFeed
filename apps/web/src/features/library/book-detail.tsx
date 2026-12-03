'use client';

import type { BookDetail, BookMode } from '@epicfeed/library';
import { fitsOnServer } from '@epicfeed/library';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BookCover } from './book-cover';
import { drawCoverJpeg, sha256 } from './book-inspector';
import type { LibraryResult } from './library-client';
import {
  coverUrl,
  deleteBook,
  getBook,
  updateBook,
  uploadBookFile,
  uploadCover,
} from './library-client';
import { PROCESS_PROMPT, fileDetail, progressCaption } from './library-view';
import { useLocalValue } from '../feed/local-state';
import { readPercent, readingPositions, savedBookItems } from './reading-state';

const STATUS_LABEL = { ready: 'pronto', pending: 'da elaborare', error: 'non riuscito' } as const;

type State =
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'ready'; readonly book: BookDetail };

/** Stato della pagina dall'esito della chiamata. */
function toState(result: LibraryResult<BookDetail>): State {
  return result.status === 'ok'
    ? { kind: 'ready', book: result.value }
    : { kind: 'failed', message: result.message };
}

/**
 * Scheda di un libro (M7, ADR 0022): copertina (con *cambia*), avanzamento
 * dei capitoli, modalità *Studiare* o *Solo leggere* e cancellazione.
 * Cambiare modalità rimette in coda tutti i capitoli per Claude Desktop.
 * Finché ci sono capitoli da elaborare, *Carica il file* manda il file al
 * server per Claude Desktop (ADR 0027), utile se il PC non ce l'ha.
 */
export function BookDetailView({ bookId }: { bookId: string }) {
  const router = useRouter();
  const coverInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  /** Avanzamento del caricamento del file (0–1), `null` se non è in corso. */
  const [uploaded, setUploaded] = useState<number | null>(null);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [pendingMode, setPendingMode] = useState<BookMode | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const positions = useLocalValue(readingPositions);
  const savedItems = useLocalValue(savedBookItems);

  const load = useCallback(async () => {
    setState(toState(await getBook(bookId)));
  }, [bookId]);

  useEffect(() => {
    let active = true;
    void getBook(bookId).then((result) => {
      if (active) setState(toState(result));
    });
    return () => {
      active = false;
    };
  }, [bookId]);

  if (state.kind === 'loading') {
    return (
      <p className="ef-lib-reading" role="status">
        Apro il libro…
      </p>
    );
  }
  if (state.kind === 'failed') {
    return (
      <div className="ef-lib-pick">
        <p className="ef-lib-problem" role="alert">
          {state.message}
        </p>
        <Link href="/library" className="ef-link">
          Torna ai libri
        </Link>
      </div>
    );
  }

  const { book } = state;

  /** Esegue un'azione mostrando l'eventuale problema. */
  const run = async (
    action: () => Promise<{ status: 'ok' } | { status: 'failed'; message: string }>,
  ) => {
    if (busy) return false;
    setBusy(true);
    setProblem(null);
    const result = await action();
    setBusy(false);
    if (result.status === 'failed') setProblem(result.message);
    return result.status === 'ok';
  };

  const changeMode = async (mode: BookMode) => {
    const ok = await run(async () => {
      const result = await updateBook(book.id, { mode });
      if (result.status === 'ok') setState({ kind: 'ready', book: result.value });
      return result;
    });
    if (ok) setPendingMode(null);
  };

  const changeCover = async (file: File) => {
    await run(async () => {
      const jpeg = await drawCoverJpeg(file).catch(() => null);
      if (!jpeg)
        return { status: 'failed', message: 'Questa immagine non si apre: scegline un’altra.' };
      const result = await uploadCover(book.id, jpeg);
      if (result.status === 'ok') await load();
      return result;
    });
  };

  /** *Carica il file*: solo lo stesso file del libro (stessa impronta). */
  const sendFile = async (file: File) => {
    await run(async () => {
      if (file.size !== book.fileBytes) {
        return { status: 'failed', message: 'Non è il file di questo libro: scegline un altro.' };
      }
      const fingerprint = await sha256(new Uint8Array(await file.arrayBuffer()));
      if (fingerprint !== book.fingerprint) {
        return { status: 'failed', message: 'Non è il file di questo libro: scegline un altro.' };
      }
      setUploaded(0);
      const result = await uploadBookFile(book.id, file, setUploaded);
      setUploaded(null);
      if (result.status === 'ok') await load();
      return result;
    });
  };

  const remove = async () => {
    if (!(await run(() => deleteBook(book.id)))) return;
    // Sul dispositivo restano solo i dati degli altri libri.
    readingPositions.set((previous) =>
      Object.fromEntries(Object.entries(previous).filter(([id]) => id !== book.id)),
    );
    savedBookItems.set((list) => list.filter((item) => item.bookId !== book.id));
    router.replace('/library');
  };

  const waiting = book.progress.ready < book.progress.total;
  const position = positions[book.id];
  const percent = readPercent(position, book.progress.total);
  const saved = savedItems.filter((item) => item.bookId === book.id);
  const readHref = `/library/${book.id}/read`;

  return (
    <>
      <Link href="/library" className="ef-link ef-lib-back">
        ‹ Libri
      </Link>
      <div className="ef-lib-head ef-lib-head-large">
        <BookCover
          title={book.title}
          format={book.format}
          src={coverUrl(book)}
          detail={fileDetail(book)}
          badge={book.mode === 'study' ? 'studio' : 'lettura'}
        />
        <div>
          <h1 className="ef-lib-title-large">{book.title}</h1>
          {book.author ? <p className="ef-lib-meta">{book.author}</p> : null}
          <p className="ef-lib-meta">
            {fileDetail(book)} · {progressCaption(book.progress)}
          </p>
          <input
            ref={coverInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void changeCover(file);
            }}
          />
          <button
            type="button"
            className="ef-link"
            disabled={busy}
            onClick={() => coverInput.current?.click()}
          >
            Cambia copertina
          </button>
        </div>
      </div>

      {problem ? (
        <p className="ef-lib-problem" role="alert">
          {problem}
        </p>
      ) : null}

      {book.progress.ready > 0 ? (
        <Link href={readHref} className="ef-cta ef-lib-read">
          {position
            ? `Riprendi · cap. ${String(position.chapter + 1)}`
            : book.mode === 'study'
              ? 'Studia'
              : 'Leggi'}
          {percent > 0 ? <small>{percent}% letto</small> : null}
        </Link>
      ) : null}

      {waiting ? (
        <div className="ef-lib-banner glass">
          <strong>
            {book.progress.ready} di {book.progress.total} capitoli pronti
          </strong>
          <span>Il resto lo crea Claude Desktop sul PC: scrivi «{PROCESS_PROMPT}».</span>
          {book.fileOnServer ? (
            <span>Il file è sul server finché Claude Desktop non ha finito, poi si cancella.</span>
          ) : fitsOnServer(book.fileBytes) ? (
            <>
              <span>
                Se il file non è sul PC, caricalo: passa dal server solo finché Claude Desktop non
                ha finito.
              </span>
              <input
                ref={fileInput}
                type="file"
                accept=".pdf,.epub,application/pdf,application/epub+zip"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void sendFile(file);
                }}
              />
              <button
                type="button"
                className="ef-link"
                disabled={busy}
                onClick={() => fileInput.current?.click()}
              >
                {uploaded === null
                  ? 'Carica il file'
                  : `Carico il file… ${String(Math.round(uploaded * 100))}%`}
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      <section className="ef-section">
        <h2>Modalità</h2>
        <div className="ef-panel">
          <div className="ef-toggle">
            <span>
              Cosa vuoi farne?
              <small>
                {book.mode === 'study'
                  ? 'Clip per concetto, quiz e ripasso'
                  : 'Passaggi chiave, senza quiz né ripasso'}
              </small>
            </span>
            <div className="ef-seg" role="group" aria-label="Modalità">
              {(['study', 'read'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={book.mode === mode}
                  disabled={busy}
                  onClick={() => {
                    if (mode !== book.mode) setPendingMode(mode);
                  }}
                >
                  {mode === 'study' ? 'Studiare' : 'Leggere'}
                </button>
              ))}
            </div>
          </div>
          {pendingMode ? (
            <div className="ef-lib-confirm">
              <p>
                {pendingMode === 'study'
                  ? 'Studiare il libro aggiunge schede, quiz e ripasso: Claude Desktop rielabora tutti i capitoli.'
                  : 'Solo leggere toglie schede e quiz: Claude Desktop rielabora tutti i capitoli.'}
              </p>
              <div className="ef-seg">
                <button
                  type="button"
                  aria-pressed="true"
                  disabled={busy}
                  onClick={() => void changeMode(pendingMode)}
                >
                  Conferma
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingMode(null);
                  }}
                >
                  Annulla
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <section className="ef-section">
        <h2>Capitoli</h2>
        <ol className="ef-panel ef-lib-status">
          {book.chapters.map((chapter) => {
            const ready = chapter.included && chapter.status === 'ready';
            const label = (
              <>
                <span>{chapter.title}</span>
                <small data-status={chapter.included ? chapter.status : 'excluded'}>
                  {position?.done.includes(chapter.position)
                    ? 'letto'
                    : chapter.included
                      ? STATUS_LABEL[chapter.status]
                      : 'escluso'}
                  {chapter.pageStart === undefined ? '' : ` · p. ${String(chapter.pageStart)}`}
                </small>
              </>
            );
            return (
              <li key={chapter.id} className={chapter.included ? '' : 'off'}>
                {ready ? (
                  <Link href={`${readHref}?c=${String(chapter.position)}`}>{label}</Link>
                ) : (
                  label
                )}
              </li>
            );
          })}
        </ol>
      </section>

      {saved.length > 0 ? (
        <section className="ef-section">
          <h2>Salvati</h2>
          <ul className="ef-panel ef-lib-status ef-lib-saved">
            {saved.map((item) => (
              <li key={item.key}>
                <Link href={`${readHref}?c=${String(item.chapter)}`}>
                  <span>«{item.text}»</span>
                  <small>
                    cap. {item.chapter + 1}
                    {item.page === null ? '' : ` · p. ${String(item.page)}`}
                  </small>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="ef-section">
        <h2>Libro</h2>
        <div className="ef-panel">
          {confirmDelete ? (
            <div className="ef-lib-confirm">
              <p>
                Il libro, il suo feed, la copertina e la copia del file sul server spariscono da
                EpicFeed. Il file sul PC resta.
              </p>
              <div className="ef-seg">
                <button
                  type="button"
                  aria-pressed="true"
                  disabled={busy}
                  onClick={() => void remove()}
                >
                  Elimina
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false);
                  }}
                >
                  Annulla
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="ef-row-link"
              onClick={() => {
                setConfirmDelete(true);
              }}
            >
              <span>Elimina libro</span>
            </button>
          )}
        </div>
      </section>
    </>
  );
}
