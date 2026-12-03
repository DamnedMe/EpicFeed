/**
 * Casi d'uso dei libri (ADR 0022): la web app crea, elenca, modifica e
 * cancella; Claude Desktop crea (scelta 1), legge i capitoli da elaborare e
 * salva il feed. Ogni operazione riguarda solo i libri dello studente indicato.
 */
import type { Clock, UserId } from '@epicfeed/shared';
import { DomainError } from '@epicfeed/shared';
import type { FeedIssue } from '@epicfeed/feed';
import type {
  BookDraft,
  BookFormat,
  BookMode,
  BookProgress,
  ChapterStatus,
  ClipLength,
  StoredChapter,
} from '../domain/book.js';
import { BOOK_LIMITS, bookProgress, nextChapterToProcess, normalizeBook } from '../domain/book.js';
import type { ChapterFeedDraft } from '../domain/chapter-feed.js';
import { checkChapterFeed } from '../domain/chapter-feed.js';
import { checkCoverImage } from '../domain/cover.js';
import { checkFilePart, filePartCount } from '../domain/server-file.js';

/** Libro salvato, senza capitoli. */
export interface StoredBook {
  readonly id: string;
  readonly title: string;
  readonly author: string | null;
  readonly format: BookFormat;
  readonly mode: BookMode;
  readonly clipLength: ClipLength;
  readonly language: string;
  readonly pageCount: number | null;
  readonly fileBytes: number;
  readonly fingerprint: string;
  readonly coverPath: string | null;
  /** C'è una copia completa del file sul server, da cui Claude Desktop può leggerlo (ADR 0027). */
  readonly fileOnServer: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Libro con i capitoli (senza i feed). */
export interface BookDetail extends StoredBook {
  readonly chapters: readonly StoredChapter[];
  readonly progress: BookProgress;
}

/** Libro nella libreria, con l'avanzamento dell'elaborazione. */
export interface BookSummary extends StoredBook {
  readonly progress: BookProgress;
}

/** Feed salvato di un capitolo. */
export interface StoredChapterFeed {
  readonly bookId: string;
  readonly position: number;
  readonly title: string;
  readonly mode: BookMode;
  readonly promptVersion: string;
  readonly generatedAt: string;
  readonly feed: ChapterFeedDraft & { readonly mode: BookMode };
}

/** Libro da creare, normalizzato, con la lingua del testo. */
export interface NewBook extends BookDraft {
  readonly language: string;
}

/** Modifiche a un libro (riga *Capitoli da includere*, *Studia*, lunghezza). */
export interface BookChanges {
  readonly title?: string | undefined;
  readonly mode?: BookMode | undefined;
  readonly clipLength?: ClipLength | undefined;
  readonly includedPositions?: readonly number[] | undefined;
}

/** Persistenza dei libri. */
export interface BookRepository {
  /** Libri dello studente. */
  count(userId: UserId): Promise<number>;
  /** Il libro con quell'impronta, se lo studente l'ha già aggiunto. */
  findByFingerprint(userId: UserId, fingerprint: string): Promise<StoredBook | null>;
  /** Crea libro e capitoli in una transazione e restituisce l'id. */
  insert(userId: UserId, book: NewBook): Promise<string>;
  /** Libri dello studente, dal più recente, con lo stato dei capitoli. */
  list(
    userId: UserId,
  ): Promise<{ book: StoredBook; chapters: Pick<StoredChapter, 'included' | 'status'>[] }[]>;
  /** Libro con i capitoli, oppure `null`. */
  load(
    userId: UserId,
    bookId: string,
  ): Promise<{ book: StoredBook; chapters: StoredChapter[] } | null>;
  /**
   * Applica le modifiche. Se `resetChapters`, tutti i capitoli tornano da
   * elaborare e perdono il feed (cambio di modalità).
   */
  update(
    userId: UserId,
    bookId: string,
    changes: BookChanges & { readonly resetChapters: boolean },
    at: Date,
  ): Promise<void>;
  /** Cancella libro e capitoli; `true` se c'era. */
  delete(userId: UserId, bookId: string): Promise<boolean>;
  /**
   * Salva (o sostituisce) la copertina e la segna nel libro.
   *
   * @returns `true` se il libro c'è.
   */
  saveCover(userId: UserId, bookId: string, data: Uint8Array, at: Date): Promise<boolean>;
  /** Copertina del libro con la data dell'ultima modifica, oppure `null`. */
  loadCover(userId: UserId, bookId: string): Promise<BookCover | null>;
  /** Feed di un capitolo pronto, oppure `null`. */
  loadChapterFeed(
    userId: UserId,
    bookId: string,
    position: number,
  ): Promise<StoredChapterFeed | null>;
  /**
   * Salva il feed di un capitolo solo se il libro è ancora nella modalità
   * indicata.
   *
   * @returns `true` se salvato.
   */
  saveChapterFeed(
    userId: UserId,
    bookId: string,
    position: number,
    data: { mode: BookMode; promptVersion: string; feed: ChapterFeedDraft; at: Date },
  ): Promise<boolean>;
  /**
   * Salva (o sostituisce) una parte del file. Caricare la parte 0 vuol dire
   * ricominciare: il libro torna senza copia completa finché non si chiude.
   *
   * @returns `true` se il libro c'è.
   */
  saveFilePart(userId: UserId, bookId: string, part: number, data: Uint8Array): Promise<boolean>;
  /**
   * Segna la copia del file come completa se ci sono tutte le parti attese
   * con la dimensione totale del file.
   *
   * @returns `not-found` se il libro non c'è, `incomplete` se mancano parti.
   */
  completeFile(
    userId: UserId,
    bookId: string,
    expected: { parts: number; bytes: number },
    at: Date,
  ): Promise<'ok' | 'incomplete' | 'not-found'>;
  /** Una parte del file, solo se la copia è completa; altrimenti `null`. */
  loadFilePart(userId: UserId, bookId: string, part: number): Promise<Uint8Array | null>;
  /** Cancella la copia del file sul server (nessun effetto se non c'è). */
  deleteFile(userId: UserId, bookId: string): Promise<void>;
  /** Segna un capitolo come fallito, con il messaggio. */
  markChapter(
    userId: UserId,
    bookId: string,
    position: number,
    status: ChapterStatus,
    error: string | null,
  ): Promise<void>;
}

/** Feed di un capitolo che non rispetta le regole, con l'elenco dei problemi. */
export class ChapterFeedValidationError extends DomainError {
  /** @param issues - Problemi trovati. */
  constructor(readonly issues: readonly FeedIssue[]) {
    super(
      'INVALID_FEED',
      `Il feed del capitolo non va bene: ${issues.map((issue) => `${issue.path}: ${issue.message}`).join('; ')}`,
    );
    this.name = 'ChapterFeedValidationError';
  }
}

/**
 * Aggiunge l'avanzamento a un libro.
 *
 * @param book - Libro salvato.
 * @param chapters - Stato dei capitoli.
 * @returns Il libro con l'avanzamento.
 */
function withProgress<T extends StoredBook>(
  book: T,
  chapters: readonly Pick<StoredChapter, 'included' | 'status'>[],
): T & { progress: BookProgress } {
  return { ...book, progress: bookProgress(chapters) };
}

/** Caso d'uso **CreateBook**: foglio *Nuovo libro* o `importa_libro` di Claude Desktop. */
export class CreateBook {
  /** @param repository - Persistenza dei libri. */
  constructor(private readonly repository: BookRepository) {}

  /**
   * @param userId - Studente.
   * @param input - Libro letto dal file, con la lingua del testo.
   * @returns L'id del libro e se è nuovo: lo stesso file aggiunto di nuovo restituisce il libro esistente.
   * @throws {@link DomainError} `INVALID_CONTENT`, `INVALID_TEXT`, `INVALID_HASH` o `LIMIT_REACHED`.
   */
  async execute(userId: UserId, input: NewBook): Promise<{ bookId: string; created: boolean }> {
    const book = { ...normalizeBook(input), language: input.language };
    const existing = await this.repository.findByFingerprint(userId, book.fingerprint);
    if (existing) return { bookId: existing.id, created: false };
    if ((await this.repository.count(userId)) >= BOOK_LIMITS.books) {
      throw new DomainError(
        'LIMIT_REACHED',
        `Hai già ${String(BOOK_LIMITS.books)} libri: cancellane qualcuno`,
      );
    }
    return { bookId: await this.repository.insert(userId, book), created: true };
  }
}

/** Caso d'uso **ListBooks**: la libreria. */
export class ListBooks {
  /** @param repository - Persistenza dei libri. */
  constructor(private readonly repository: BookRepository) {}

  /**
   * @param userId - Studente.
   * @returns I libri con l'avanzamento, dal più recente.
   */
  async execute(userId: UserId): Promise<BookSummary[]> {
    const rows = await this.repository.list(userId);
    return rows.map(({ book, chapters }) => withProgress(book, chapters));
  }
}

/** Caso d'uso **GetBook**: scheda del libro con i capitoli. */
export class GetBook {
  /** @param repository - Persistenza dei libri. */
  constructor(private readonly repository: BookRepository) {}

  /**
   * @param userId - Studente.
   * @param bookId - Libro.
   * @returns Libro, capitoli e avanzamento.
   * @throws {@link DomainError} `NOT_FOUND`.
   */
  async execute(userId: UserId, bookId: string): Promise<BookDetail> {
    const loaded = await this.repository.load(userId, bookId);
    if (!loaded) throw new DomainError('NOT_FOUND', 'Libro non trovato');
    return { ...withProgress(loaded.book, loaded.chapters), chapters: loaded.chapters };
  }
}

/** Caso d'uso **UpdateBook**: titolo, lunghezza, capitoli inclusi, *Studia*. */
export class UpdateBook {
  /**
   * @param repository - Persistenza dei libri.
   * @param clock - Orologio.
   */
  constructor(
    private readonly repository: BookRepository,
    private readonly clock: Clock,
  ) {}

  /**
   * Cambiare modalità rimette in coda tutti i capitoli: il feed di lettura non
   * ha schede né domande, e viceversa.
   *
   * @param userId - Studente.
   * @param bookId - Libro.
   * @param changes - Modifiche.
   * @returns Il libro aggiornato.
   * @throws {@link DomainError} `NOT_FOUND` o `INVALID_CONTENT`.
   */
  async execute(userId: UserId, bookId: string, changes: BookChanges): Promise<BookDetail> {
    const loaded = await this.repository.load(userId, bookId);
    if (!loaded) throw new DomainError('NOT_FOUND', 'Libro non trovato');
    if (changes.includedPositions !== undefined) {
      const known = new Set(loaded.chapters.map((chapter) => chapter.position));
      if (changes.includedPositions.length === 0) {
        throw new DomainError('INVALID_CONTENT', 'Includi almeno un capitolo');
      }
      if (changes.includedPositions.some((position) => !known.has(position))) {
        throw new DomainError('INVALID_CONTENT', 'Capitolo inesistente');
      }
    }
    const title =
      changes.title === undefined
        ? undefined
        : normalizeBook({ ...toDraft(loaded), title: changes.title }).title;
    const resetChapters = changes.mode !== undefined && changes.mode !== loaded.book.mode;
    await this.repository.update(
      userId,
      bookId,
      { ...changes, title, resetChapters },
      this.clock.now(),
    );
    return new GetBook(this.repository).execute(userId, bookId);
  }
}

/**
 * Ricostruisce la forma di creazione di un libro salvato, per riusare i
 * controlli del dominio.
 *
 * @param loaded - Libro e capitoli.
 * @returns Il libro come bozza.
 */
function toDraft(loaded: { book: StoredBook; chapters: readonly StoredChapter[] }): BookDraft {
  const { book } = loaded;
  return {
    title: book.title,
    format: book.format,
    mode: book.mode,
    clipLength: book.clipLength,
    fileBytes: book.fileBytes,
    fingerprint: book.fingerprint,
    ...(book.pageCount === null ? {} : { pageCount: book.pageCount }),
    chapters: loaded.chapters,
  };
}

/** Caso d'uso **DeleteBook**. */
export class DeleteBook {
  /** @param repository - Persistenza dei libri. */
  constructor(private readonly repository: BookRepository) {}

  /**
   * @param userId - Studente.
   * @param bookId - Libro.
   * @throws {@link DomainError} `NOT_FOUND`.
   */
  async execute(userId: UserId, bookId: string): Promise<void> {
    if (!(await this.repository.delete(userId, bookId))) {
      throw new DomainError('NOT_FOUND', 'Libro non trovato');
    }
  }
}

/** Copertina salvata. */
export interface BookCover {
  readonly data: Uint8Array;
  readonly updatedAt: string;
}

/**
 * Caso d'uso **SaveBookCover**: l'app (foglio *Nuovo libro*, *cambia*) o
 * `importa_libro` salvano la copertina del libro.
 */
export class SaveBookCover {
  /**
   * @param repository - Persistenza dei libri.
   * @param clock - Orologio.
   */
  constructor(
    private readonly repository: BookRepository,
    private readonly clock: Clock,
  ) {}

  /**
   * @param userId - Studente.
   * @param bookId - Libro.
   * @param data - Immagine JPEG.
   * @throws {@link DomainError} `INVALID_CONTENT`, `LIMIT_REACHED` o `NOT_FOUND`.
   */
  async execute(userId: UserId, bookId: string, data: Uint8Array): Promise<void> {
    checkCoverImage(data);
    if (!(await this.repository.saveCover(userId, bookId, data, this.clock.now()))) {
      throw new DomainError('NOT_FOUND', 'Libro non trovato');
    }
  }
}

/** Caso d'uso **GetBookCover**: l'app mostra la copertina. */
export class GetBookCover {
  /** @param repository - Persistenza dei libri. */
  constructor(private readonly repository: BookRepository) {}

  /**
   * @param userId - Studente.
   * @param bookId - Libro.
   * @returns La copertina.
   * @throws {@link DomainError} `NOT_FOUND` se il libro o la copertina mancano.
   */
  async execute(userId: UserId, bookId: string): Promise<BookCover> {
    const cover = await this.repository.loadCover(userId, bookId);
    if (!cover) throw new DomainError('NOT_FOUND', 'Copertina non trovata');
    return cover;
  }
}

/** Caso d'uso **GetChapterFeed**: il lettore apre un capitolo pronto. */
export class GetChapterFeed {
  /** @param repository - Persistenza dei libri. */
  constructor(private readonly repository: BookRepository) {}

  /**
   * @param userId - Studente.
   * @param bookId - Libro.
   * @param position - Capitolo.
   * @returns Il feed del capitolo.
   * @throws {@link DomainError} `NOT_FOUND` se il libro non c'è o il capitolo non è pronto.
   */
  async execute(userId: UserId, bookId: string, position: number): Promise<StoredChapterFeed> {
    const feed = await this.repository.loadChapterFeed(userId, bookId, position);
    if (!feed) throw new DomainError('NOT_FOUND', 'Capitolo non ancora pronto');
    return feed;
  }
}

/** Libro da elaborare per Claude Desktop, con il prossimo capitolo. */
export interface BookToProcess {
  readonly book: StoredBook;
  readonly progress: BookProgress;
  readonly nextChapter: StoredChapter;
}

/** Caso d'uso **ListBooksToProcess**: `libri_da_elaborare` di Claude Desktop. */
export class ListBooksToProcess {
  /** @param repository - Persistenza dei libri. */
  constructor(private readonly repository: BookRepository) {}

  /**
   * @param userId - Studente.
   * @returns I libri con almeno un capitolo incluso non pronto, dal più vecchio.
   */
  async execute(userId: UserId): Promise<BookToProcess[]> {
    const summaries = await this.repository.list(userId);
    const result: BookToProcess[] = [];
    for (const { book, chapters } of [...summaries].reverse()) {
      if (bookProgress(chapters).status === 'ready') continue;
      const loaded = await this.repository.load(userId, book.id);
      const next = loaded ? nextChapterToProcess(loaded.chapters) : undefined;
      if (loaded && next)
        result.push({ book, progress: bookProgress(loaded.chapters), nextChapter: next });
    }
    return result;
  }
}

/** Caso d'uso **SaveChapterFeed**: `salva_feed_capitolo` di Claude Desktop. */
export class SaveChapterFeed {
  /**
   * @param repository - Persistenza dei libri.
   * @param clock - Orologio.
   */
  constructor(
    private readonly repository: BookRepository,
    private readonly clock: Clock,
  ) {}

  /**
   * @param userId - Studente.
   * @param bookId - Libro.
   * @param position - Capitolo.
   * @param input - Modalità per cui è stato generato, versione del prompt e feed.
   * @returns L'avanzamento del libro dopo il salvataggio.
   * @throws {@link DomainError} `NOT_FOUND`, `SOURCES_CHANGED` (modalità cambiata), oppure {@link ChapterFeedValidationError}.
   */
  async execute(
    userId: UserId,
    bookId: string,
    position: number,
    input: { mode: BookMode; promptVersion: string; feed: ChapterFeedDraft },
  ): Promise<BookProgress> {
    const loaded = await this.repository.load(userId, bookId);
    const chapter = loaded?.chapters.find((item) => item.position === position);
    if (!loaded || !chapter) throw new DomainError('NOT_FOUND', 'Capitolo non trovato');
    if (loaded.book.mode !== input.mode) {
      throw new DomainError(
        'SOURCES_CHANGED',
        'Il libro ha cambiato modalità: rileggi il capitolo',
      );
    }
    const issues = checkChapterFeed(input.feed, {
      mode: input.mode,
      format: loaded.book.format,
      pageStart: chapter.pageStart,
      pageEnd: chapter.pageEnd,
    });
    if (issues.length > 0) throw new ChapterFeedValidationError(issues);
    const saved = await this.repository.saveChapterFeed(userId, bookId, position, {
      ...input,
      at: this.clock.now(),
    });
    if (!saved)
      throw new DomainError(
        'SOURCES_CHANGED',
        'Il libro ha cambiato modalità: rileggi il capitolo',
      );
    const after = await this.repository.load(userId, bookId);
    const progress = bookProgress(after?.chapters ?? []);
    // Libro completo: la copia del file sul server non serve più (ADR 0027).
    if (progress.status === 'ready' && after?.book.fileOnServer) {
      await this.repository.deleteFile(userId, bookId);
    }
    return progress;
  }
}

/** Caso d'uso **ReportChapterError**: il capitolo non si riesce a elaborare (testo assente, file cambiato). */
export class ReportChapterError {
  /** @param repository - Persistenza dei libri. */
  constructor(private readonly repository: BookRepository) {}

  /**
   * @param userId - Studente.
   * @param bookId - Libro.
   * @param position - Capitolo.
   * @param error - Cosa non va, mostrato nell'app.
   * @throws {@link DomainError} `NOT_FOUND`.
   */
  async execute(userId: UserId, bookId: string, position: number, error: string): Promise<void> {
    const loaded = await this.repository.load(userId, bookId);
    if (!loaded?.chapters.some((chapter) => chapter.position === position)) {
      throw new DomainError('NOT_FOUND', 'Capitolo non trovato');
    }
    await this.repository.markChapter(
      userId,
      bookId,
      position,
      'error',
      error.trim().slice(0, 1000),
    );
  }
}

/**
 * Caso d'uso **UploadBookFilePart** (ADR 0027): l'app carica il file del
 * libro una parte alla volta, così Claude Desktop può elaborarlo anche se il
 * file non è sul PC (libro aggiunto dal telefono).
 */
export class UploadBookFilePart {
  /** @param repository - Persistenza dei libri. */
  constructor(private readonly repository: BookRepository) {}

  /**
   * @param userId - Studente.
   * @param bookId - Libro.
   * @param part - Indice della parte (da 0).
   * @param data - Byte della parte.
   * @throws {@link DomainError} `NOT_FOUND`, `LIMIT_REACHED`, `INVALID_POSITION` o `INVALID_CONTENT`.
   */
  async execute(userId: UserId, bookId: string, part: number, data: Uint8Array): Promise<void> {
    const loaded = await this.repository.load(userId, bookId);
    if (!loaded) throw new DomainError('NOT_FOUND', 'Libro non trovato');
    checkFilePart(loaded.book.fileBytes, part, data.byteLength);
    if (!(await this.repository.saveFilePart(userId, bookId, part, data))) {
      throw new DomainError('NOT_FOUND', 'Libro non trovato');
    }
  }
}

/** Caso d'uso **CompleteBookFile**: l'app ha inviato tutte le parti. */
export class CompleteBookFile {
  /**
   * @param repository - Persistenza dei libri.
   * @param clock - Orologio.
   */
  constructor(
    private readonly repository: BookRepository,
    private readonly clock: Clock,
  ) {}

  /**
   * @param userId - Studente.
   * @param bookId - Libro.
   * @throws {@link DomainError} `NOT_FOUND`, oppure `INVALID_CONTENT` se mancano parti.
   */
  async execute(userId: UserId, bookId: string): Promise<void> {
    const loaded = await this.repository.load(userId, bookId);
    if (!loaded) throw new DomainError('NOT_FOUND', 'Libro non trovato');
    const { fileBytes } = loaded.book;
    const outcome = await this.repository.completeFile(
      userId,
      bookId,
      { parts: filePartCount(fileBytes), bytes: fileBytes },
      this.clock.now(),
    );
    if (outcome === 'not-found') throw new DomainError('NOT_FOUND', 'Libro non trovato');
    if (outcome === 'incomplete') {
      throw new DomainError('INVALID_CONTENT', 'Il file non è arrivato tutto: riprova');
    }
  }
}

/**
 * Caso d'uso **ReadBookFilePart**: Claude Desktop scarica il file dal server
 * quando non lo trova sul PC.
 */
export class ReadBookFilePart {
  /** @param repository - Persistenza dei libri. */
  constructor(private readonly repository: BookRepository) {}

  /**
   * @param userId - Studente.
   * @param bookId - Libro.
   * @param part - Indice della parte.
   * @returns I byte della parte.
   * @throws {@link DomainError} `NOT_FOUND` se il libro o la copia completa non ci sono.
   */
  async execute(userId: UserId, bookId: string, part: number): Promise<Uint8Array> {
    const data = await this.repository.loadFilePart(userId, bookId, part);
    if (!data) throw new DomainError('NOT_FOUND', 'Il file del libro non è sul server');
    return data;
  }
}
