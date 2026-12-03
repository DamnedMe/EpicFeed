'use client';

import type { BookMode, ClipLength } from '@epicfeed/library';
import { fitsOnServer } from '@epicfeed/library';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../feed/icons';
import { Sheet } from '../feed/sheets';
import { BookCover } from './book-cover';
import type { InspectedBook } from './book-inspector';
import { inspectBook } from './book-inspector';
import { createBook, uploadBookFile } from './library-client';
import { PROCESS_PROMPT, formatBytes } from './library-view';

const LENGTHS: readonly { value: ClipLength; label: string }[] = [
  { value: 'short', label: 'Breve' },
  { value: 'medium', label: 'Media' },
  { value: 'long', label: 'Lunga' },
];

type Step =
  | { readonly kind: 'pick'; readonly problem?: string }
  | { readonly kind: 'reading'; readonly name: string }
  | { readonly kind: 'ready'; readonly book: InspectedBook; readonly file: File }
  | { readonly kind: 'no-outline'; readonly book: InspectedBook };

/**
 * Foglio *Nuovo libro* (ADR 0022, scelta 1): lo studente sceglie un PDF o un
 * EPUB, l'app lo legge nel browser (titolo, capitoli, copertina, impronta) e
 * lui decide se studiarlo o solo leggerlo, quali capitoli includere e quanto
 * lunghe le clip. Poi l'app carica il file sul server (ADR 0027), così Claude
 * Desktop lo elabora anche se il libro arriva dal telefono; il server lo
 * cancella quando tutti i capitoli sono pronti. Oltre 50 MB il file non si
 * carica e Claude Desktop lo cerca sul PC dall'impronta.
 */
export function NewBookSheet({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (bookId: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>({ kind: 'pick' });
  const [mode, setMode] = useState<BookMode>('study');
  const [length, setLength] = useState<ClipLength>('short');
  const [included, setIncluded] = useState<ReadonlySet<number>>(new Set());
  const [showChapters, setShowChapters] = useState(false);
  const [saving, setSaving] = useState(false);
  /** Avanzamento del caricamento del file (0–1), `null` se non è in corso. */
  const [uploaded, setUploaded] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  /** Legge il file scelto. */
  const read = async (file: File) => {
    setStep({ kind: 'reading', name: file.name });
    try {
      const book = await inspectBook(file);
      setIncluded(new Set(book.chapters.map((chapter) => chapter.position)));
      setStep(
        book.chapters.length === 0 ? { kind: 'no-outline', book } : { kind: 'ready', book, file },
      );
    } catch (error) {
      setStep({
        kind: 'pick',
        problem: error instanceof Error ? error.message : 'Non riesco a leggere il file.',
      });
    }
  };

  /** *Crea il feed*. */
  const create = async (book: InspectedBook, file: File) => {
    if (saving || included.size === 0) return;
    setSaving(true);
    setProblem(null);
    // Ripetere dopo un errore è sicuro: lo stesso file restituisce lo stesso libro.
    const result = await createBook(book, { mode, clipLength: length, included });
    if (result.status !== 'ok') {
      setSaving(false);
      setProblem(result.message);
      return;
    }
    if (fitsOnServer(file.size)) {
      setUploaded(0);
      const upload = await uploadBookFile(result.value, file, setUploaded);
      setUploaded(null);
      if (upload.status === 'failed') {
        setSaving(false);
        setProblem(`Il libro c’è, ma il file non è arrivato: ${upload.message}`);
        return;
      }
    }
    setSaving(false);
    onCreated(result.value);
  };

  const toggleChapter = (position: number) => {
    const next = new Set(included);
    if (next.has(position)) next.delete(position);
    else next.add(position);
    setIncluded(next);
  };

  return (
    <Sheet title="Nuovo libro" onClose={onClose}>
      <input
        ref={input}
        type="file"
        accept=".pdf,.epub,application/pdf,application/epub+zip"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void read(file);
        }}
      />

      {step.kind === 'pick' ? (
        <div className="ef-lib-pick">
          <p>
            Scegli un PDF o un EPUB senza DRM, dal telefono o dal PC. Il libro è visibile solo a te.
          </p>
          {step.problem ? (
            <p className="ef-lib-problem" role="alert">
              {step.problem}
            </p>
          ) : null}
          <button type="button" className="ef-cta" onClick={() => input.current?.click()}>
            Scegli il file
          </button>
          <p className="ef-lib-note">
            Il feed lo crea Claude Desktop sul PC: il file passa dal server solo finché non ha
            finito, poi si cancella. Oltre 50 MB tienilo sul PC, per esempio in
            Documenti\EpicFeed\Libri o in Download.
          </p>
        </div>
      ) : null}

      {step.kind === 'reading' ? (
        <p className="ef-lib-reading" role="status">
          Leggo «{step.name}»…
        </p>
      ) : null}

      {step.kind === 'no-outline' ? (
        <div className="ef-lib-pick">
          <BookHead book={step.book} />
          <p>
            Questo PDF non ha segnalibri, quindi non so dove cominciano i capitoli. Aggiungilo da
            Claude Desktop sul PC: legge i titoli delle pagine e propone i capitoli. Scrivi per
            esempio:
          </p>
          <p className="ef-lib-prompt">
            aggiungi a EpicFeed il libro {step.book.fileName}, da studiare
          </p>
          <button type="button" className="ef-cta" onClick={() => input.current?.click()}>
            Scegli un altro file
          </button>
        </div>
      ) : null}

      {step.kind === 'ready' ? (
        <div className="ef-lib-form">
          <BookHead book={step.book} />

          <p className="ef-lib-label">Cosa vuoi farne?</p>
          <div className="ef-lib-modes" role="radiogroup" aria-label="Modalità">
            <ModeCard
              icon="study"
              title="Studiare"
              text="Clip per concetto, quiz a fine capitolo e ripasso degli errori"
              checked={mode === 'study'}
              onSelect={() => {
                setMode('study');
              }}
            />
            <ModeCard
              icon="read"
              title="Solo leggere"
              text="Feed di passaggi chiave, senza quiz né ripasso"
              checked={mode === 'read'}
              onSelect={() => {
                setMode('read');
              }}
            />
          </div>

          <div className="ef-panel">
            <button
              type="button"
              className="ef-row-link"
              aria-expanded={showChapters}
              onClick={() => {
                setShowChapters(!showChapters);
              }}
            >
              <span>Capitoli da includere</span>
              <small>
                {included.size === step.book.chapters.length
                  ? `Tutti (${String(included.size)})`
                  : `${String(included.size)} di ${String(step.book.chapters.length)}`}
              </small>
            </button>
            {showChapters ? (
              <ul className="ef-lib-chapters">
                {step.book.chapters.map((chapter) => (
                  <li key={chapter.position}>
                    <label>
                      <input
                        type="checkbox"
                        checked={included.has(chapter.position)}
                        onChange={() => {
                          toggleChapter(chapter.position);
                        }}
                      />
                      <span>{chapter.title}</span>
                      {chapter.pageStart === undefined ? null : (
                        <small>p. {chapter.pageStart}</small>
                      )}
                    </label>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="ef-toggle">
              <span>Lunghezza delle clip</span>
              <div className="ef-seg" role="group" aria-label="Lunghezza delle clip">
                {LENGTHS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={length === option.value}
                    onClick={() => {
                      setLength(option.value);
                    }}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <p className="ef-lib-note">
            {fitsOnServer(step.file.size)
              ? 'Il file passa dal server solo finché Claude Desktop non ha finito, poi si cancella.'
              : 'Il file supera 50 MB: resta sul tuo dispositivo, tienilo anche sul PC.'}{' '}
            Il libro è visibile solo a te. Poi, in Claude Desktop sul PC: «{PROCESS_PROMPT}».
          </p>
          {problem ? (
            <p className="ef-lib-problem" role="alert">
              {problem}
            </p>
          ) : null}
          {included.size === 0 ? (
            <p className="ef-lib-problem">Includi almeno un capitolo.</p>
          ) : null}
          <button
            type="button"
            className="ef-cta"
            disabled={saving || included.size === 0}
            onClick={() => void create(step.book, step.file)}
          >
            {uploaded !== null
              ? `Carico il file… ${String(Math.round(uploaded * 100))}%`
              : saving
                ? 'Creo il libro…'
                : problem
                  ? 'Riprova'
                  : 'Crea il feed'}
          </button>
        </div>
      ) : null}
    </Sheet>
  );
}

/** Copertina, titolo e dati del file letto. */
function BookHead({ book }: { book: InspectedBook }) {
  // Un indirizzo per l'anteprima, rilasciato quando il foglio si chiude.
  const src = useMemo(() => (book.cover ? URL.createObjectURL(book.cover) : null), [book.cover]);
  useEffect(
    () => () => {
      if (src) URL.revokeObjectURL(src);
    },
    [src],
  );
  return (
    <div className="ef-lib-head">
      <BookCover title={book.title} format={book.format} src={src} size="small" />
      <div>
        <p className="ef-lib-title">{book.title}</p>
        {book.author ? <p className="ef-lib-meta">{book.author}</p> : null}
        <p className="ef-lib-meta">
          {[
            book.format.toUpperCase(),
            book.pageCount === null ? null : `${String(book.pageCount)} pagine`,
            book.chapters.length > 0 ? `${String(book.chapters.length)} capitoli` : null,
            formatBytes(book.fileBytes),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p className="ef-lib-meta">
          {book.cover
            ? book.format === 'pdf'
              ? 'Copertina presa dalla prima pagina'
              : 'Copertina presa dal libro'
            : 'Copertina disegnata dal titolo'}
        </p>
      </div>
    </div>
  );
}

/** Scheda di scelta della modalità (Studiare / Solo leggere). */
function ModeCard({
  icon,
  title,
  text,
  checked,
  onSelect,
}: {
  icon: 'study' | 'read';
  title: string;
  text: string;
  checked: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      className="ef-lib-mode"
      onClick={onSelect}
    >
      <Icon name={icon} />
      <strong>{title}</strong>
      <span>{text}</span>
    </button>
  );
}
