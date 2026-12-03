import type {
  CorrectionCompletion,
  ReportErrorRequest,
  StoredCorrection,
  StudySubjectsResponse,
  SubjectFeedResponse,
  ImportSlidesRequest,
  ImportSlidesResponse,
  LessonSourcesResponse,
  LessonsToGenerateResponse,
  SaveLessonFeedRequest,
  OwnedLessonsResponse,
  SaveLessonFeedResponse,
} from '@epicfeed/feed';
import type {
  LessonForExamResponse,
  LessonsForExamResponse,
  SaveExamBankRequest,
  ExamCorrectionDraftRequest,
  SubmissionsResponse,
  SaveExamBankResponse,
  SubjectsForExamResponse,
  SaveExamPackRequest,
  SaveExamPackResponse,
} from '@epicfeed/exam';
import type { ProgressPut, ProgressResponse } from '@epicfeed/review';
import type { StoredQuestion } from '@epicfeed/assistant';
import type { CreateBookRequest, SaveChapterFeedRequest } from '@epicfeed/library';
import {
  bookCreatedResponseSchema,
  bookResponseSchema,
  booksToProcessResponseSchema,
  chapterSavedResponseSchema,
} from '@epicfeed/library';
import { questionsResponseSchema } from '@epicfeed/assistant';
import { apiErrorSchema } from '@epicfeed/shared';
import { progressPutResponseSchema, progressResponseSchema } from '@epicfeed/review';
import {
  correctionsResponseSchema,
  importSlidesResponseSchema,
  ownedLessonsResponseSchema,
  lessonSourcesResponseSchema,
  lessonsToGenerateResponseSchema,
  saveLessonFeedResponseSchema,
  storedCorrectionSchema,
  studySubjectsResponseSchema,
  subjectFeedResponseSchema,
} from '@epicfeed/feed';
import {
  lessonForExamResponseSchema,
  lessonsForExamResponseSchema,
  saveExamBankResponseSchema,
  saveCorrectionResponseSchema,
  submissionsResponseSchema,
  saveExamPackResponseSchema,
  subjectsForExamResponseSchema,
} from '@epicfeed/exam';
import * as z from 'zod';

/** Risposta di `POST /api/generation/corrections`. */
const reportSavedSchema = z.object({ correction: storedCorrectionSchema });

/** Risposta di `POST /api/generation/corrections/:id/completion`. */
const completionSavedSchema = z.object({ saved: z.literal(true) });

/** Problema puntuale restituito dall'API (feed non valido). */
export interface ApiIssue {
  readonly path: string;
  readonly message: string;
}

/**
 * Errore di una chiamata all'API di EpicFeed. Il messaggio è già pensato per
 * essere mostrato a Claude (e quindi allo studente): niente dettagli interni.
 */
export class ApiRequestError extends Error {
  /**
   * @param status - Codice HTTP (0 se la richiesta non è arrivata al server).
   * @param code - Codice stabile dell'errore (`UNAUTHORIZED`, `INVALID_FEED`…).
   * @param message - Messaggio leggibile.
   * @param issues - Problemi puntuali del feed, se presenti.
   */
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly issues: readonly ApiIssue[] = [],
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

/** Configurazione del client. */
export interface EpicFeedApiOptions {
  /** Origine della web app, es. `https://study-feed-steel.vercel.app`. */
  readonly baseUrl: string;
  /** Token "genera" (`sfg_…`). */
  readonly token: string;
  /** Implementazione di `fetch`, sostituibile nei test. */
  readonly fetch?: typeof fetch;
  /** Tempo massimo di una richiesta. */
  readonly timeoutMs?: number;
}

/**
 * Client dell'API di generazione di EpicFeed, usato dal server MCP.
 *
 * - Il token viaggia solo nell'header `Authorization`, mai nell'URL, e solo
 *   verso l'origine configurata (HTTPS, o HTTP solo verso localhost).
 * - Ogni risposta è validata con gli schemi zod dei pacchetti `@epicfeed/feed` ed `@epicfeed/exam`: una
 *   risposta inattesa diventa un errore chiaro, non dati sbagliati per Claude.
 */
export class EpicFeedApi {
  private readonly baseUrl: URL;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  /**
   * @param options - Origine, token e opzioni.
   * @throws Error se l'origine non è HTTPS (o HTTP verso localhost).
   */
  constructor(private readonly options: EpicFeedApiOptions) {
    this.baseUrl = new URL(options.baseUrl);
    const local = ['localhost', '127.0.0.1'].includes(this.baseUrl.hostname);
    if (this.baseUrl.protocol !== 'https:' && !(local && this.baseUrl.protocol === 'http:')) {
      throw new Error("L'indirizzo di EpicFeed deve usare HTTPS.");
    }
    this.fetchImpl = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 30_000;
  }

  /**
   * Lezioni da generare e totali.
   *
   * @param limit - Massimo di lezioni (1–100).
   * @returns La risposta validata.
   */
  async listLessons(limit: number): Promise<LessonsToGenerateResponse> {
    return this.request(
      `/api/generation/lessons?limit=${String(limit)}`,
      { method: 'GET' },
      lessonsToGenerateResponseSchema,
    );
  }

  /**
   * Fonti di una lezione.
   *
   * @param lessonId - Id della lezione.
   * @returns La risposta validata.
   */
  async readLesson(lessonId: string): Promise<LessonSourcesResponse> {
    return this.request(
      `/api/generation/lessons/${encodeURIComponent(lessonId)}`,
      { method: 'GET' },
      lessonSourcesResponseSchema,
    );
  }

  /**
   * Salva il feed di una lezione.
   *
   * @param body - Richiesta già validata.
   * @returns La risposta validata.
   */
  async saveFeed(body: SaveLessonFeedRequest): Promise<SaveLessonFeedResponse> {
    return this.request(
      `/api/generation/lessons/${encodeURIComponent(body.lessonId)}/feed`,
      { method: 'POST', body: JSON.stringify(body) },
      saveLessonFeedResponseSchema,
    );
  }

  /**
   * Tutte le lezioni importate, con le slide già presenti.
   *
   * @returns La risposta validata.
   */
  async listCatalog(): Promise<OwnedLessonsResponse> {
    return this.request('/api/generation/catalog', { method: 'GET' }, ownedLessonsResponseSchema);
  }

  /**
   * Invia il testo delle slide di una lezione.
   *
   * @param lessonId - Id della lezione.
   * @param body - Presentazioni della lezione.
   * @returns La risposta validata.
   */
  async importSlides(lessonId: string, body: ImportSlidesRequest): Promise<ImportSlidesResponse> {
    return this.request(
      `/api/generation/lessons/${encodeURIComponent(lessonId)}/slides`,
      { method: 'POST', body: JSON.stringify(body) },
      importSlidesResponseSchema,
    );
  }

  /**
   * Lezioni con un feed ma senza pacchetto d'esame, e totali.
   *
   * @param limit - Massimo di lezioni (1–100).
   * @returns La risposta validata.
   */
  async listExamLessons(limit: number): Promise<LessonsForExamResponse> {
    return this.request(
      `/api/generation/exam?limit=${String(limit)}`,
      { method: 'GET' },
      lessonsForExamResponseSchema,
    );
  }

  /**
   * Feed di una lezione (in inglese) per scrivere il pacchetto d'esame.
   *
   * @param lessonId - Id della lezione.
   * @returns La risposta validata.
   */
  async readLessonForExam(lessonId: string): Promise<LessonForExamResponse> {
    return this.request(
      `/api/generation/lessons/${encodeURIComponent(lessonId)}/exam`,
      { method: 'GET' },
      lessonForExamResponseSchema,
    );
  }

  /**
   * Salva il pacchetto d'esame di una lezione.
   *
   * @param body - Richiesta già validata.
   * @returns La risposta validata.
   */
  async saveExamPack(body: SaveExamPackRequest): Promise<SaveExamPackResponse> {
    return this.request(
      `/api/generation/lessons/${encodeURIComponent(body.lessonId)}/exam`,
      { method: 'POST', body: JSON.stringify(body) },
      saveExamPackResponseSchema,
    );
  }

  /**
   * Materie con almeno un feed, con i concetti, per la banca d'esame.
   *
   * @returns La risposta validata.
   */
  async listExamSubjects(): Promise<SubjectsForExamResponse> {
    return this.request(
      '/api/generation/exam/subjects',
      { method: 'GET' },
      subjectsForExamResponseSchema,
    );
  }

  /**
   * Salva la banca degli esercizi d'esame di una materia.
   *
   * @param body - Richiesta già validata.
   * @returns La risposta validata.
   */
  async saveExamBank(body: SaveExamBankRequest): Promise<SaveExamBankResponse> {
    return this.request(
      `/api/generation/exam/subjects/${encodeURIComponent(body.subjectId)}/bank`,
      { method: 'POST', body: JSON.stringify(body) },
      saveExamBankResponseSchema,
    );
  }

  /**
   * Risposte dello studente in attesa della correzione di Claude.
   *
   * @returns La risposta validata.
   */
  async listSubmissionsToCorrect(): Promise<SubmissionsResponse> {
    return this.request(
      '/api/generation/exam/submissions',
      { method: 'GET' },
      submissionsResponseSchema,
    );
  }

  /**
   * Salva la correzione di un invio.
   *
   * @param id - Id dell'invio.
   * @param correction - Correzione già validata.
   */
  async saveCorrection(id: string, correction: ExamCorrectionDraftRequest): Promise<void> {
    await this.request(
      `/api/generation/exam/submissions/${encodeURIComponent(id)}/correction`,
      { method: 'POST', body: JSON.stringify({ correction }) },
      saveCorrectionResponseSchema,
    );
  }

  /**
   * Segnalazioni dello studente in attesa di Claude (M5, ADR 0020).
   *
   * @returns La risposta validata.
   */
  async listPendingReports(): Promise<{ corrections: StoredCorrection[] }> {
    return this.request(
      '/api/generation/corrections',
      { method: 'GET' },
      correctionsResponseSchema,
    );
  }

  /**
   * Salva il lavoro di Claude su una segnalazione.
   *
   * @param id - Id della segnalazione.
   * @param completion - Esito già validato.
   */
  async completeReport(id: string, completion: CorrectionCompletion): Promise<void> {
    await this.request(
      `/api/generation/corrections/${encodeURIComponent(id)}/completion`,
      { method: 'POST', body: JSON.stringify({ completion }) },
      completionSavedSchema,
    );
  }

  /**
   * Materie con lezioni importate (assistente di studio, M6).
   *
   * @returns La risposta validata.
   */
  async listStudySubjects(): Promise<StudySubjectsResponse> {
    return this.request(
      '/api/generation/study/subjects',
      { method: 'GET' },
      studySubjectsResponseSchema,
    );
  }

  /**
   * Feed di tutta una materia, come lo scarica la web app.
   *
   * @param subjectId - Id della materia.
   * @returns La risposta validata.
   */
  async readStudySubject(subjectId: string): Promise<SubjectFeedResponse> {
    return this.request(
      `/api/generation/study/subjects/${encodeURIComponent(subjectId)}`,
      { method: 'GET' },
      subjectFeedResponseSchema,
    );
  }

  /**
   * Copia cifrata dei progressi (ADR 0018), da decifrare sul PC.
   *
   * @returns La copia, oppure `null` se lo studente non l'ha ancora sincronizzata.
   */
  async readProgress(): Promise<ProgressResponse | null> {
    try {
      return await this.request(
        '/api/generation/progress',
        { method: 'GET' },
        progressResponseSchema,
      );
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 404) return null;
      throw error;
    }
  }

  /**
   * Scrive la copia cifrata sul PC (risposte dei quiz in chat).
   *
   * @param body - Copia cifrata e versione di partenza.
   * @returns La nuova versione, oppure `null` se nel frattempo è cambiata (`409`).
   */
  async writeProgress(body: ProgressPut): Promise<number | null> {
    try {
      const { revision } = await this.request(
        '/api/generation/progress',
        { method: 'PUT', body: JSON.stringify(body) },
        progressPutResponseSchema,
      );
      return revision;
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409) return null;
      throw error;
    }
  }

  /**
   * Salva una correzione che lo studente ha chiesto a Claude e confermato.
   *
   * @param body - Correzione già validata, con l'id scelto dal server MCP.
   * @returns La correzione salvata.
   */
  async reportError(body: ReportErrorRequest): Promise<StoredCorrection> {
    const { correction } = await this.request(
      '/api/generation/corrections',
      { method: 'POST', body: JSON.stringify(body) },
      reportSavedSchema,
    );
    return correction;
  }

  /**
   * Domande in coda dello studente, in attesa di risposta (M6, al massimo 5).
   *
   * @returns Le domande, dalla più vecchia.
   */
  async listPendingQuestions(): Promise<StoredQuestion[]> {
    const { questions } = await this.request(
      '/api/generation/questions',
      { method: 'GET' },
      questionsResponseSchema,
    );
    return questions;
  }

  /**
   * Salva la risposta di Claude a una domanda in coda.
   *
   * @param id - Id della domanda.
   * @param answer - Risposta.
   */
  async answerQuestion(id: string, answer: string): Promise<void> {
    await this.request(
      `/api/generation/questions/${encodeURIComponent(id)}/answer`,
      { method: 'POST', body: JSON.stringify({ answer }) },
      completionSavedSchema,
    );
  }

  /**
   * Crea un libro letto sul PC (M7, ADR 0022). Lo stesso file restituisce il libro esistente.
   *
   * @param body - Libro con i capitoli.
   * @returns Id del libro e se è nuovo.
   */
  async createBook(body: CreateBookRequest): Promise<z.infer<typeof bookCreatedResponseSchema>> {
    return this.request(
      '/api/generation/books',
      { method: 'POST', body: JSON.stringify(body) },
      bookCreatedResponseSchema,
    );
  }

  /**
   * Libri con capitoli da elaborare, ognuno con il prossimo capitolo.
   *
   * @returns La risposta validata.
   */
  async listBooksToProcess(): Promise<z.infer<typeof booksToProcessResponseSchema>> {
    return this.request('/api/generation/books', { method: 'GET' }, booksToProcessResponseSchema);
  }

  /**
   * Scheda di un libro con i capitoli.
   *
   * @param bookId - Libro.
   * @returns Il libro.
   */
  async readBook(bookId: string): Promise<z.infer<typeof bookResponseSchema>['book']> {
    const { book } = await this.request(
      `/api/generation/books/${encodeURIComponent(bookId)}`,
      { method: 'GET' },
      bookResponseSchema,
    );
    return book;
  }

  /**
   * Salva il feed di un capitolo.
   *
   * @param bookId - Libro.
   * @param position - Capitolo.
   * @param body - Modalità, versione del prompt e feed.
   * @returns L'avanzamento del libro.
   */
  async saveChapterFeed(
    bookId: string,
    position: number,
    body: SaveChapterFeedRequest,
  ): Promise<z.infer<typeof chapterSavedResponseSchema>['progress']> {
    const { progress } = await this.request(
      `/api/generation/books/${encodeURIComponent(bookId)}/chapters/${String(position)}`,
      { method: 'PUT', body: JSON.stringify(body) },
      chapterSavedResponseSchema,
    );
    return progress;
  }

  /**
   * Segnala un capitolo che non si riesce a elaborare.
   *
   * @param bookId - Libro.
   * @param position - Capitolo.
   * @param error - Motivo, mostrato nell'app.
   */
  async reportChapterError(bookId: string, position: number, error: string): Promise<void> {
    await this.request(
      `/api/generation/books/${encodeURIComponent(bookId)}/chapters/${String(position)}/error`,
      { method: 'POST', body: JSON.stringify({ error }) },
      completionSavedSchema,
    );
  }

  /**
   * Copertina del libro (JPEG già ridisegnato sul PC).
   *
   * @param bookId - Libro.
   * @param jpeg - Immagine, al massimo 300 KB.
   */
  async uploadBookCover(bookId: string, jpeg: Uint8Array): Promise<void> {
    await this.request(
      `/api/generation/books/${encodeURIComponent(bookId)}/cover`,
      {
        method: 'PUT',
        body: new Blob([jpeg.slice()], { type: 'image/jpeg' }),
        headers: { 'content-type': 'image/jpeg' },
      },
      completionSavedSchema,
    );
  }

  /**
   * Una parte da 4 MB del file di un libro caricato dall'app (ADR 0027), per
   * leggere i capitoli quando il file non è sul PC.
   *
   * @param bookId - Libro.
   * @param part - Indice della parte (da 0).
   * @returns I byte della parte.
   * @throws {@link ApiRequestError} `NOT_FOUND` se il file non è sul server.
   */
  async downloadBookFilePart(bookId: string, part: number): Promise<Uint8Array> {
    const response = await this.send(
      `/api/generation/books/${encodeURIComponent(bookId)}/file/${String(part)}`,
      { method: 'GET', headers: { accept: 'application/octet-stream' } },
    );
    if (!response.ok) await this.fail(response);
    return new Uint8Array(await response.arrayBuffer());
  }

  private async request<T>(path: string, init: RequestInit, schema: z.ZodType<T>): Promise<T> {
    const response = await this.send(path, init);
    if (!response.ok) await this.fail(response);
    const json: unknown = await response.json().catch(() => null);
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new ApiRequestError(
        response.status,
        'BAD_RESPONSE',
        'Risposta inattesa da EpicFeed: forse il server MCP va aggiornato.',
      );
    }
    return parsed.data;
  }

  /** Invia la richiesta con il token; un guasto di rete diventa un errore per lo studente. */
  private async send(path: string, init: RequestInit): Promise<Response> {
    const url = new URL(path, this.baseUrl);
    try {
      return await this.fetchImpl(url, {
        ...init,
        headers: {
          authorization: `Bearer ${this.options.token}`,
          accept: 'application/json',
          ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(init.headers as Record<string, string> | undefined),
        },
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new ApiRequestError(
        0,
        'NETWORK',
        'EpicFeed non risponde: controlla la connessione a internet e riprova.',
      );
    }
  }

  /** Traduce una risposta d'errore nell'eccezione con codice e messaggio del server. */
  private async fail(response: Response): Promise<never> {
    const json: unknown = await response.json().catch(() => null);
    const parsed = apiErrorSchema.safeParse(json);
    if (parsed.success) {
      const { code, message, issues } = parsed.data.error;
      throw new ApiRequestError(response.status, code, message, issues ?? []);
    }
    throw new ApiRequestError(
      response.status,
      'HTTP',
      `EpicFeed ha risposto ${String(response.status)}.`,
    );
  }
}
