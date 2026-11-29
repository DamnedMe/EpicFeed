/**
 * Libri personali (M7, ADR 0005): un PDF o un EPUB senza DRM che lo studente
 * trasforma in feed con Claude Desktop. Regole pure: forma del libro, capitoli,
 * avanzamento dell'elaborazione e filtri della libreria.
 */
import { DomainError, requireTitle } from '@epicfeed/shared';

/** Formato del file. */
export type BookFormat = 'pdf' | 'epub';

/** Cosa farne: studiarlo (schede, quiz, ripasso) o solo leggerlo (passaggi chiave). */
export type BookMode = 'study' | 'read';

/** Lunghezza delle schede o dei passaggi scelta nel foglio *Nuovo libro*. */
export type ClipLength = 'short' | 'medium' | 'long';

/** Stato di un capitolo: da elaborare, pronto o fallito (Claude Desktop riprova). */
export type ChapterStatus = 'pending' | 'ready' | 'error';

/** Stato complessivo del libro, ricavato dai capitoli inclusi. */
export type BookStatus = 'new' | 'processing' | 'ready';

/** Limiti dei libri. */
export const BOOK_LIMITS = {
  /** Dimensione massima del file (200 MB). */
  fileBytes: 200 * 1024 * 1024,
  /** Capitoli per libro. */
  chapters: 200,
  /** Caratteri del titolo e dell'autore. */
  title: 200,
  author: 200,
  /** Caratteri del titolo di un capitolo. */
  chapterTitle: 300,
  /** Pagine di un PDF. */
  pages: 5000,
  /** Libri per studente. */
  books: 300,
} as const;

/** Impronta SHA-256 del file, in esadecimale minuscolo. */
const FINGERPRINT_PATTERN = /^[0-9a-f]{64}$/;

/** Capitolo come lo legge il browser o il server MCP dal file. */
export interface ChapterDraft {
  /** Posizione nel libro, da 0. */
  readonly position: number;
  readonly title: string;
  /** Prima e ultima pagina (PDF, da 1). Assenti per l'EPUB. */
  readonly pageStart?: number;
  readonly pageEnd?: number;
  /** Documento del capitolo nell'EPUB (voce dello spine). Assente per il PDF. */
  readonly href?: string;
  /** Se il capitolo entra nel feed (riga *Capitoli da includere*). */
  readonly included: boolean;
}

/** Libro come si crea, dall'app o da Claude Desktop. */
export interface BookDraft {
  readonly title: string;
  readonly author?: string;
  readonly format: BookFormat;
  readonly mode: BookMode;
  readonly clipLength: ClipLength;
  /** Pagine del PDF; per l'EPUB può mancare. */
  readonly pageCount?: number;
  readonly fileBytes: number;
  /** SHA-256 del file: Claude Desktop ritrova così il file sul PC. */
  readonly fingerprint: string;
  readonly chapters: readonly ChapterDraft[];
}

/** Capitolo salvato, con lo stato dell'elaborazione. */
export interface StoredChapter extends ChapterDraft {
  readonly id: string;
  readonly status: ChapterStatus;
}

/**
 * Controlla un libro prima di salvarlo e ne restituisce la forma normalizzata
 * (titoli compattati).
 *
 * @param draft - Libro da controllare.
 * @returns Il libro normalizzato.
 * @throws {@link DomainError} `INVALID_CONTENT` (o `INVALID_TEXT`) con il primo problema trovato.
 */
export function normalizeBook(draft: BookDraft): BookDraft {
  const title = requireTitle(draft.title, 'Il titolo', BOOK_LIMITS.title);
  const author =
    draft.author === undefined || draft.author.trim() === ''
      ? undefined
      : requireTitle(draft.author, "L'autore", BOOK_LIMITS.author);
  if (!FINGERPRINT_PATTERN.test(draft.fingerprint)) {
    throw new DomainError('INVALID_HASH', "L'impronta del file non è uno SHA-256");
  }
  if (!Number.isSafeInteger(draft.fileBytes) || draft.fileBytes <= 0) {
    throw new DomainError('INVALID_CONTENT', 'La dimensione del file non è valida');
  }
  if (draft.fileBytes > BOOK_LIMITS.fileBytes) {
    throw new DomainError('LIMIT_REACHED', 'Il file supera 200 MB');
  }
  if (draft.format === 'pdf') requirePageCount(draft.pageCount);
  const chapters = normalizeChapters(draft.format, draft.chapters, draft.pageCount);
  const normalized: BookDraft = { ...draft, title, chapters };
  if (author === undefined) {
    // Un autore vuoto equivale a nessun autore.
    delete (normalized as { author?: string }).author;
    return normalized;
  }
  return { ...normalized, author };
}

/**
 * Verifica il numero di pagine di un PDF.
 *
 * @param pageCount - Pagine dichiarate.
 * @throws {@link DomainError} `INVALID_CONTENT` se manca o è fuori dai limiti.
 */
function requirePageCount(pageCount: number | undefined): void {
  if (
    pageCount === undefined ||
    !Number.isSafeInteger(pageCount) ||
    pageCount < 1 ||
    pageCount > BOOK_LIMITS.pages
  ) {
    throw new DomainError('INVALID_CONTENT', 'Il numero di pagine del PDF non è valido');
  }
}

/**
 * Controlla i capitoli: posizioni 0..n-1 in ordine, almeno uno incluso, pagine
 * crescenti e dentro il PDF, documento indicato per l'EPUB.
 *
 * @param format - Formato del libro.
 * @param chapters - Capitoli letti dal file.
 * @param pageCount - Pagine del PDF.
 * @returns I capitoli con i titoli normalizzati.
 * @throws {@link DomainError} `INVALID_CONTENT` con il primo problema trovato.
 */
export function normalizeChapters(
  format: BookFormat,
  chapters: readonly ChapterDraft[],
  pageCount?: number,
): ChapterDraft[] {
  if (chapters.length === 0) {
    throw new DomainError('INVALID_CONTENT', 'Il libro non ha capitoli');
  }
  if (chapters.length > BOOK_LIMITS.chapters) {
    throw new DomainError(
      'LIMIT_REACHED',
      `Il libro supera ${String(BOOK_LIMITS.chapters)} capitoli`,
    );
  }
  if (!chapters.some((chapter) => chapter.included)) {
    throw new DomainError('INVALID_CONTENT', 'Includi almeno un capitolo');
  }
  let previousEnd = 0;
  return chapters.map((chapter, index) => {
    if (chapter.position !== index) {
      throw new DomainError('INVALID_CONTENT', 'I capitoli devono essere in ordine, da 0');
    }
    const title = requireTitle(
      chapter.title,
      `Il titolo del capitolo ${String(index + 1)}`,
      BOOK_LIMITS.chapterTitle,
    );
    if (format === 'pdf') {
      const { pageStart, pageEnd } = chapter;
      if (
        pageStart === undefined ||
        pageEnd === undefined ||
        !Number.isSafeInteger(pageStart) ||
        !Number.isSafeInteger(pageEnd) ||
        pageStart < 1 ||
        pageEnd < pageStart ||
        pageStart < previousEnd ||
        (pageCount !== undefined && pageEnd > pageCount)
      ) {
        throw new DomainError(
          'INVALID_CONTENT',
          `Pagine del capitolo ${String(index + 1)} non valide`,
        );
      }
      previousEnd = pageEnd;
      return { position: index, title, pageStart, pageEnd, included: chapter.included };
    }
    if (chapter.href === undefined || chapter.href.trim() === '') {
      throw new DomainError(
        'INVALID_CONTENT',
        `Manca il documento del capitolo ${String(index + 1)}`,
      );
    }
    return { position: index, title, href: chapter.href, included: chapter.included };
  });
}

/** Avanzamento dell'elaborazione: "cap. 3 di 14". */
export interface BookProgress {
  /** Capitoli inclusi già pronti. */
  readonly ready: number;
  /** Capitoli inclusi in tutto. */
  readonly total: number;
  /** Capitoli inclusi falliti, da riprovare. */
  readonly failed: number;
  readonly status: BookStatus;
}

/**
 * Calcola l'avanzamento dell'elaborazione sui soli capitoli inclusi.
 *
 * @param chapters - Capitoli del libro.
 * @returns Pronti, totale, falliti e stato del libro.
 */
export function bookProgress(
  chapters: readonly Pick<StoredChapter, 'included' | 'status'>[],
): BookProgress {
  const included = chapters.filter((chapter) => chapter.included);
  const ready = included.filter((chapter) => chapter.status === 'ready').length;
  const failed = included.filter((chapter) => chapter.status === 'error').length;
  const total = included.length;
  const status: BookStatus = ready === 0 ? 'new' : ready === total ? 'ready' : 'processing';
  return { ready, total, failed, status };
}

/**
 * Prossimo capitolo da elaborare: il primo incluso non pronto, in ordine.
 * Prima quelli mai provati, poi quelli falliti.
 *
 * @param chapters - Capitoli del libro.
 * @returns Il capitolo, o `undefined` se il libro è completo.
 */
export function nextChapterToProcess<
  T extends Pick<StoredChapter, 'position' | 'included' | 'status'>,
>(chapters: readonly T[]): T | undefined {
  const sorted = [...chapters].sort((a, b) => a.position - b.position);
  return (
    sorted.find((chapter) => chapter.included && chapter.status === 'pending') ??
    sorted.find((chapter) => chapter.included && chapter.status === 'error')
  );
}

/** Filtro della libreria: Tutti, Studio, Lettura. */
export type LibraryFilter = 'all' | BookMode;

/**
 * Applica il filtro della libreria.
 *
 * @param books - Libri dello studente.
 * @param filter - Filtro scelto.
 * @returns I libri che passano il filtro, nello stesso ordine.
 */
export function filterBooks<T extends { readonly mode: BookMode }>(
  books: readonly T[],
  filter: LibraryFilter,
): T[] {
  return filter === 'all' ? [...books] : books.filter((book) => book.mode === filter);
}
