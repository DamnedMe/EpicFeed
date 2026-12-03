import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { BookMode, ChapterDraft, ClipLength } from '@epicfeed/library';
import {
  bookLanguageSchema,
  chapterFeedDraftSchema,
  chaptersFromOutline,
  checkChapterFeed,
  guessLanguage,
} from '@epicfeed/library';
import * as z from 'zod';
import type { EpicFeedApi } from '../api-client.js';
import { issuesResult, text, withErrors } from '../tool-results.js';
import type { BookFile } from './book-file.js';
import { openBookFile } from './book-file.js';
import type { BookLocator } from './locator.js';
import { defaultBookFolders } from './locator.js';
import type { ServerBookFile } from './server-copy.js';
import { downloadBookFile, saveBookCopy } from './server-copy.js';
import { BOOK_CHAPTER_INSTRUCTIONS, BOOK_PROMPT_VERSION } from './prompt.js';

/** Operazioni dell'API usate dagli strumenti dei libri (sostituibili nei test). */
export type LibraryApi = Pick<
  EpicFeedApi,
  | 'createBook'
  | 'uploadBookCover'
  | 'listBooksToProcess'
  | 'readBook'
  | 'saveChapterFeed'
  | 'reportChapterError'
  | 'downloadBookFilePart'
>;

/** File dei libri sul PC (sostituibili nei test). */
export interface BookFiles {
  open(path: string): Promise<BookFile>;
  readonly locator: Pick<BookLocator, 'find' | 'remember'>;
  /**
   * Salva sul PC il file scaricato dal server (ADR 0027).
   *
   * @returns Il percorso del file salvato.
   */
  saveCopy(book: Pick<ServerBookFile, 'title' | 'format'>, data: Uint8Array): Promise<string>;
}

/**
 * File reali del PC.
 *
 * @param locator - Ricerca dei file con l'indice locale.
 * @param folder - Dove salvare i file scaricati dal server (`Documenti\EpicFeed\Libri`).
 * @returns L'accesso ai file.
 */
export function defaultBookFiles(
  locator: BookLocator,
  folder: string = defaultBookFolders()[0] ?? '.',
): BookFiles {
  return {
    open: openBookFile,
    locator,
    saveCopy: (book, data) => saveBookCopy(folder, book, data),
  };
}

type Book = Awaited<ReturnType<LibraryApi['readBook']>>;

const modeSchema = z.enum(['study', 'read']);
const MODE_LABEL: Record<BookMode, string> = { study: 'da studiare', read: 'da leggere' };

/**
 * Registra gli strumenti dei libri (M7, ADR 0022): `importa_libro`,
 * `libri_da_elaborare`, `leggi_capitolo`, `salva_feed_capitolo`,
 * `segnala_capitolo` e il prompt `elabora_libri`.
 *
 * In memoria tiene solo l'ultimo libro aperto e i capitoli letti, per non
 * rileggere il file a ogni capitolo e controllare il feed prima di inviarlo.
 *
 * @param server - Server MCP.
 * @param api - Client dell'API di EpicFeed.
 * @param files - File dei libri sul PC.
 */
export function registerLibraryTools(server: McpServer, api: LibraryApi, files: BookFiles): void {
  let opened: BookFile | null = null;
  const readChapters = new Map<string, { book: Book; chapter: Book['chapters'][number] }>();

  /** Apre un file, riusando l'ultimo se è lo stesso. */
  const open = async (path: string): Promise<BookFile> => {
    if (opened?.path !== path) opened = await files.open(path);
    return opened;
  };

  server.registerTool(
    'importa_libro',
    {
      title: 'Importa libro',
      description:
        "Aggiunge a EpicFeed un libro PDF o EPUB senza DRM che si trova sul PC dello studente: legge titolo, capitoli e lingua, crea il libro nell'app e ricorda dove sta il file. Il file non viene caricato.",
      inputSchema: {
        percorso: z.string().min(1).describe('Percorso del file PDF o EPUB sul PC.'),
        modalita: modeSchema.describe(
          'study per studiarlo (schede, quiz, ripasso), read per leggerlo soltanto.',
        ),
        lunghezza: z
          .enum(['short', 'medium', 'long'])
          .optional()
          .describe('Quante schede o passaggi per capitolo (predefinito short).'),
        lingua: bookLanguageSchema
          .optional()
          .describe('Lingua del libro (es. it, en), se il file non la dichiara.'),
        capitoli: z
          .array(
            z.object({
              titolo: z.string().min(1).max(300),
              pagina_inizio: z.number().int().min(1),
            }),
          )
          .max(200)
          .optional()
          .describe(
            'Solo per un PDF senza segnalibri: i capitoli proposti, con la pagina d’inizio.',
          ),
        escludi: z
          .array(z.number().int().min(0))
          .optional()
          .describe(
            'Posizioni (da 0) dei capitoli da non includere nel feed, es. prefazione o indice analitico.',
          ),
      },
      annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ percorso, modalita, lunghezza, lingua, capitoli, escludi }) =>
      withErrors(async () => {
        const opening = await fileOrError(() => open(percorso));
        if (!opening.ok) return opening.result;
        const file = opening.value;

        let chapters: ChapterDraft[] = [...file.chapters];
        if (chapters.length === 0 && file.format === 'pdf') {
          if (!capitoli?.length) return askForChapters(file);
          const outline = capitoli
            .filter((chapter) => chapter.pagina_inizio <= (file.pageCount ?? 0))
            .map((chapter) => ({ title: chapter.titolo, page: chapter.pagina_inizio }))
            .sort((a, b) => a.page - b.page);
          chapters = chaptersFromOutline(outline, file.pageCount ?? 1);
        }
        if (chapters.length === 0) return text('Non trovo capitoli in questo libro.');
        const excluded = new Set(escludi ?? []);
        chapters = chapters.map((chapter) => ({
          ...chapter,
          included: !excluded.has(chapter.position),
        }));

        const language = lingua ?? file.language ?? guessLanguage(await file.sample());
        const created = await api.createBook({
          title: file.title,
          ...(file.author ? { author: file.author } : {}),
          format: file.format,
          mode: modalita,
          clipLength: lunghezza ?? 'short',
          language,
          ...(file.pageCount === null ? {} : { pageCount: file.pageCount }),
          fileBytes: file.fileBytes,
          fingerprint: file.fingerprint,
          chapters,
        });
        await files.locator.remember(created.bookId, file.path);
        const cover = created.created ? await uploadCover(api, created.bookId, file) : false;
        const included = chapters.filter((chapter) => chapter.included);
        const lines = [
          created.created
            ? `Ho aggiunto "${file.title}" a EpicFeed, ${MODE_LABEL[modalita]} (${file.format.toUpperCase()}, lingua ${language}).`
            : `"${file.title}" era già in EpicFeed: uso il libro esistente.`,
          `libro_id: ${created.bookId}`,
          `Capitoli nel feed: ${String(included.length)} di ${String(chapters.length)}.${cover ? ' Copertina presa dal libro.' : ''}`,
          ...chapters.map(
            (chapter) =>
              `- ${String(chapter.position)}. ${chapter.title}${chapter.pageStart === undefined ? '' : ` (pp. ${String(chapter.pageStart)}–${String(chapter.pageEnd)})`}${chapter.included ? '' : ' — escluso'}`,
          ),
          '',
          'Ora elabora i capitoli: leggi_capitolo con questo libro_id, poi salva_feed_capitolo, finché libri_da_elaborare non ha più capitoli.',
        ];
        return text(lines.join('\n'));
      }),
  );

  server.registerTool(
    'libri_da_elaborare',
    {
      title: 'Libri da elaborare',
      description:
        'Elenca i libri EpicFeed dello studente con capitoli ancora da trasformare in feed, con il prossimo capitolo di ognuno.',
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () =>
      withErrors(async () => {
        const { books } = await api.listBooksToProcess();
        if (books.length === 0)
          return text('Tutti i libri sono pronti: non ci sono capitoli da elaborare.');
        const lines = ['Libri da elaborare, dal più vecchio:'];
        for (const { book, progress, nextChapter } of books) {
          lines.push(
            `- "${book.title}" (${MODE_LABEL[book.mode]}): ${String(progress.ready)} di ${String(progress.total)} capitoli pronti${progress.failed > 0 ? `, ${String(progress.failed)} non riusciti` : ''}. Prossimo: ${String(nextChapter.position)}. ${nextChapter.title} — libro_id: ${book.id}`,
          );
        }
        return text(lines.join('\n'));
      }),
  );

  server.registerTool(
    'leggi_capitolo',
    {
      title: 'Leggi capitolo',
      description:
        'Legge dal file sul PC il testo di un capitolo di un libro EpicFeed e restituisce le istruzioni per crearne il feed. Senza capitolo legge il prossimo da elaborare.',
      inputSchema: {
        libro_id: z.uuid().describe('Id del libro, da libri_da_elaborare o importa_libro.'),
        capitolo: z.number().int().min(0).optional().describe('Posizione del capitolo (da 0).'),
        percorso: z
          .string()
          .min(1)
          .optional()
          .describe('Percorso del file, se EpicFeed non lo trova da solo.'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ libro_id, capitolo, percorso }) =>
      withErrors(async () => {
        const book = await api.readBook(libro_id);
        const chapter =
          capitolo === undefined
            ? (book.chapters.find((item) => item.included && item.status === 'pending') ??
              book.chapters.find((item) => item.included && item.status === 'error'))
            : book.chapters.find((item) => item.position === capitolo);
        if (!chapter) return text(`"${book.title}" non ha capitoli da elaborare.`);

        let path = await files.locator.find(book, percorso);
        let downloadedTo: string | null = null;
        if (!path && book.fileOnServer) {
          // Libro aggiunto dal telefono: il file è sul server finché il libro non è pronto.
          const download = await fileOrError(async () => {
            const data = await downloadBookFile(book, (part) =>
              api.downloadBookFilePart(book.id, part),
            );
            const saved = await files.saveCopy(book, data);
            await files.locator.remember(book.id, saved);
            return saved;
          });
          if (!download.ok) return download.result;
          path = downloadedTo = download.value;
        }
        if (!path) {
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: `Non trovo sul PC il file di "${book.title}" (${book.format.toUpperCase()}, ${(book.fileBytes / 1_048_576).toFixed(1)} MB) in Documenti\\EpicFeed\\Libri, Documenti, Download o Scrivania, e non è sul server di EpicFeed. Chiedi allo studente dove si trova e richiama leggi_capitolo con percorso; oppure, se il file è sul telefono, può caricarlo dall'app (Libri › il libro › Carica il file, fino a 50 MB) e poi richiami leggi_capitolo.`,
              },
            ],
          };
        }
        const opening = await fileOrError(() => open(path));
        if (!opening.ok) return opening.result;
        const reading = await fileOrError(() => opening.value.readChapter(chapter));
        if (!reading.ok) return reading.result;
        const content = reading.value;
        readChapters.set(`${book.id}:${String(chapter.position)}`, { book, chapter });

        const pages =
          chapter.pageStart === undefined
            ? ''
            : `, pagine ${String(chapter.pageStart)}–${String(chapter.pageEnd)}`;
        const header = [
          `Libro: "${book.title}"${book.author ? ` di ${book.author}` : ''} (${book.format.toUpperCase()}, lingua ${book.language})`,
          `libro_id: ${book.id} · capitolo: ${String(chapter.position)} · modalita: ${book.mode} · lunghezza: ${book.clipLength}`,
          `Capitolo ${String(chapter.position)}: ${chapter.title}${pages}`,
          downloadedTo
            ? `Il file non era sul PC: l'ho scaricato da EpicFeed e salvato in ${downloadedTo}. Il server lo cancella quando tutti i capitoli sono pronti.`
            : '',
          content.truncated
            ? 'Il capitolo è molto lungo: qui sotto c’è solo la prima parte. Lavora su questa.'
            : '',
        ].filter((line) => line !== '');
        const result: CallToolResult = {
          content: [
            { type: 'text', text: header.join('\n') },
            {
              type: 'text',
              text: `--- Testo del capitolo ---\n${content.text}\n--- Fine del capitolo ---`,
            },
            { type: 'text', text: BOOK_CHAPTER_INSTRUCTIONS },
          ],
        };
        return result;
      }),
  );

  server.registerTool(
    'salva_feed_capitolo',
    {
      title: 'Salva feed del capitolo',
      description:
        "Salva in EpicFeed il feed di un capitolo (idea, passaggi e, per i libri da studiare, schede, domande e concetti; ogni testo in it ed en). Controlla il feed prima di inviarlo e restituisce l'avanzamento del libro.",
      inputSchema: {
        libro_id: z.uuid().describe('Id del libro, come in leggi_capitolo.'),
        capitolo: z
          .number()
          .int()
          .min(0)
          .describe('Posizione del capitolo, come in leggi_capitolo.'),
        modalita: modeSchema.describe('La modalità indicata da leggi_capitolo.'),
        feed: chapterFeedDraftSchema.describe('Il feed del capitolo.'),
      },
      annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ libro_id, capitolo, modalita, feed }) =>
      withErrors(async () => {
        const known = readChapters.get(`${libro_id.toLowerCase()}:${String(capitolo)}`);
        if (known) {
          const issues = checkChapterFeed(feed, {
            mode: modalita,
            format: known.book.format,
            pageStart: known.chapter.pageStart,
            pageEnd: known.chapter.pageEnd,
          });
          if (issues.length > 0) return issuesResult(issues, 'salva_feed_capitolo');
        }
        const progress = await api.saveChapterFeed(libro_id, capitolo, {
          promptVersion: BOOK_PROMPT_VERSION,
          mode: modalita,
          feed,
        });
        const done = progress.ready === progress.total;
        return text(
          `Capitolo ${String(capitolo)} salvato (${String(feed.passages.length)} passaggi, ${String(feed.cards.length)} schede, ${String(feed.quiz.length)} domande). Libro: ${String(progress.ready)} di ${String(progress.total)} capitoli pronti.${done ? ' Il libro è completo.' : ' Passa al capitolo successivo con leggi_capitolo.'}`,
        );
      }, 'salva_feed_capitolo'),
  );

  server.registerTool(
    'segnala_capitolo',
    {
      title: 'Segnala capitolo non elaborabile',
      description:
        "Segna un capitolo che non si riesce a trasformare (testo assente, illeggibile o non pertinente): lo studente lo vede nell'app e il capitolo passa in fondo alla coda.",
      inputSchema: {
        libro_id: z.uuid(),
        capitolo: z.number().int().min(0),
        motivo: z.string().min(1).max(500).describe('Cosa non va, in una frase per lo studente.'),
      },
      annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ libro_id, capitolo, motivo }) =>
      withErrors(async () => {
        await api.reportChapterError(libro_id, capitolo, motivo);
        return text(
          `Capitolo ${String(capitolo)} segnato come non elaborabile. Passa al successivo.`,
        );
      }),
  );

  server.registerPrompt(
    'elabora_libri',
    {
      title: 'Elabora i miei libri',
      description: 'Trasforma in feed tutti i capitoli dei libri EpicFeed ancora da elaborare.',
    },
    () => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Elabora tutti i capitoli dei miei libri EpicFeed ancora da fare, uno alla volta, con gli strumenti di EpicFeed.\n\n${BOOK_CHAPTER_INSTRUCTIONS}`,
          },
        },
      ],
    }),
  );
}

/**
 * Invia la copertina del libro, se il file ne ha una. Non blocca l'import:
 * senza copertina l'app disegna quella tipografica.
 *
 * @returns `true` se la copertina è stata salvata.
 */
async function uploadCover(api: LibraryApi, bookId: string, file: BookFile): Promise<boolean> {
  try {
    const jpeg = await file.cover();
    if (!jpeg) return false;
    await api.uploadBookCover(bookId, jpeg);
    return true;
  } catch {
    return false;
  }
}

/**
 * Esegue un'operazione sul file e trasforma i suoi errori (file mancante,
 * protetto, senza testo) in un risultato per Claude.
 */
async function fileOrError<T>(
  work: () => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; result: CallToolResult }> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    return {
      ok: false,
      result: {
        isError: true,
        content: [
          {
            type: 'text',
            text: error instanceof Error ? error.message : 'Non riesco a leggere il file.',
          },
        ],
      },
    };
  }
}

/**
 * PDF senza segnalibri: prima riga delle pagine, perché Claude proponga i
 * capitoli e richiami `importa_libro` con `capitoli`.
 */
function askForChapters(file: BookFile): CallToolResult {
  const lines = file.headings
    .filter((heading) => heading.line.length > 0)
    .map((heading) => `p. ${String(heading.page)}: ${heading.line}`);
  return text(
    [
      `"${file.title}" non ha segnalibri: servono i capitoli. Ecco la prima riga di ogni pagina (${String(file.pageCount)} pagine).`,
      'Riconosci i titoli dei capitoli (di solito "Capitolo N", "Chapter N" o un titolo su una pagina quasi vuota) e richiama importa_libro con gli stessi parametri e capitoli: [{ titolo, pagina_inizio }].',
      '',
      ...lines,
    ].join('\n'),
  );
}

/** Lunghezze ammesse, per i test. */
export const CLIP_LENGTHS: readonly ClipLength[] = ['short', 'medium', 'long'];
