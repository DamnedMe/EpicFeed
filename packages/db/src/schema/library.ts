/**
 * Libri personali (M7, ADR 0005): catalogo e capitoli con il feed generato da
 * Claude Desktop. Area privata: ogni riga la vede solo il proprietario, niente
 * condivisione né deduplica tra studenti. Il file del libro arriva qui solo
 * di passaggio (ADR 0027): caricato dall'app, resta in `book_file_parts`
 * finché Claude Desktop non ha elaborato tutti i capitoli.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { authUid, authUsers, authenticatedRole } from 'drizzle-orm/supabase';
import { id, createdAt } from './columns.js';

/** Libro dello studente: dati letti dal file, modalità e copertina. */
export const books = pgTable(
  'books',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    author: text('author'),
    format: text('format').notNull(),
    mode: text('mode').notNull(),
    clipLength: text('clip_length').notNull(),
    /** Lingua del testo del libro (codice ISO 639-1), rilevata o indicata. */
    language: text('language').notNull(),
    pageCount: integer('page_count'),
    fileBytes: integer('file_bytes').notNull(),
    /** SHA-256 del file: Claude Desktop ritrova così il file sul PC. */
    fingerprint: text('fingerprint').notNull(),
    /** Percorso della copertina nel bucket privato; null = copertina tipografica. */
    coverPath: text('cover_path'),
    /**
     * Quando l'app ha finito di caricare il file sul server (ADR 0027);
     * null = nessuna copia completa sul server.
     */
    fileUploadedAt: timestamp('file_uploaded_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('books_user_fingerprint_key').on(t.userId, t.fingerprint),
    check('books_title_check', sql`char_length(title) between 1 and 200`),
    check('books_author_check', sql`author is null or char_length(author) between 1 and 200`),
    check('books_format_check', sql`format in ('pdf', 'epub')`),
    check('books_mode_check', sql`mode in ('study', 'read')`),
    check('books_clip_length_check', sql`clip_length in ('short', 'medium', 'long')`),
    check('books_language_check', sql`language ~ '^[a-z]{2}$'`),
    check(
      'books_page_count_check',
      sql`(format = 'pdf') = (page_count is not null) and (page_count is null or page_count between 1 and 5000)`,
    ),
    check('books_file_bytes_check', sql`file_bytes between 1 and 209715200`),
    check('books_fingerprint_check', sql`fingerprint ~ '^[0-9a-f]{64}$'`),
    check(
      'books_cover_path_check',
      sql`cover_path is null or cover_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.](jpg|png|webp)$'`,
    ),
    index('books_user_idx').on(t.userId, t.createdAt),
    pgPolicy('books_select_own', {
      for: 'select',
      to: authenticatedRole,
      using: sql`${t.userId} = ${authUid}`,
    }),
  ],
).enableRLS();

/**
 * Capitolo di un libro con il suo feed. `feed` è il documento validato con lo
 * schema del capitolo di `@epicfeed/library`, presente solo quando lo stato è
 * `ready`.
 */
export const bookChapters = pgTable(
  'book_chapters',
  {
    id: id(),
    bookId: uuid('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    /** Copia del proprietario del libro: la policy non deve leggere `books`. */
    userId: uuid('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    title: text('title').notNull(),
    pageStart: integer('page_start'),
    pageEnd: integer('page_end'),
    href: text('href'),
    included: boolean('included').notNull().default(true),
    status: text('status').notNull().default('pending'),
    feed: jsonb('feed'),
    promptVersion: text('prompt_version'),
    generatedAt: timestamp('generated_at', { withTimezone: true }),
    /** Ultimo errore di elaborazione, per dirlo a Claude Desktop e nell'app. */
    error: text('error'),
  },
  (t) => [
    unique('book_chapters_book_position_key').on(t.bookId, t.position),
    check('book_chapters_position_check', sql`position between 0 and 199`),
    check('book_chapters_title_check', sql`char_length(title) between 1 and 300`),
    check(
      'book_chapters_location_check',
      sql`(href is null and page_start is not null and page_end is not null and page_start between 1 and page_end)
        or (href is not null and page_start is null and page_end is null and char_length(href) between 1 and 500)`,
    ),
    check('book_chapters_status_check', sql`status in ('pending', 'ready', 'error')`),
    check(
      'book_chapters_feed_check',
      sql`(status = 'ready') = (feed is not null) and (feed is null or pg_column_size(feed) <= 1048576)`,
    ),
    check(
      'book_chapters_prompt_version_check',
      sql`prompt_version is null or prompt_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[.][0-9]{1,3}$'`,
    ),
    check('book_chapters_error_check', sql`error is null or char_length(error) <= 1000`),
    index('book_chapters_user_idx').on(t.userId, t.status),
    pgPolicy('book_chapters_select_own', {
      for: 'select',
      to: authenticatedRole,
      using: sql`${t.userId} = ${authUid}`,
    }),
  ],
).enableRLS();

/** Colonna `bytea`: byte grezzi, letti come `Uint8Array`. */
const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => 'bytea',
});

/**
 * Copertina di un libro (JPEG, al massimo 300 KB): presa dalla prima pagina o
 * dall'EPUB, oppure scelta dallo studente. Sta in una tabella a sé per non
 * appesantire l'elenco dei libri; la servono le API, solo al proprietario.
 */
export const bookCovers = pgTable(
  'book_covers',
  {
    bookId: uuid('book_id')
      .primaryKey()
      .references(() => books.id, { onDelete: 'cascade' }),
    /** Copia del proprietario del libro: la policy non deve leggere `books`. */
    userId: uuid('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    data: bytea('data').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('book_covers_data_check', sql`octet_length(data) between 1 and 307200`),
    pgPolicy('book_covers_select_own', {
      for: 'select',
      to: authenticatedRole,
      using: sql`${t.userId} = ${authUid}`,
    }),
  ],
).enableRLS();

/**
 * Copia temporanea del file di un libro (ADR 0027), in parti da 4 MB perché
 * ogni richiesta alle funzioni Vercel resta sotto 4,5 MB. La carica l'app
 * (anche dal telefono), la scarica Claude Desktop quando il file non è sul PC
 * e si cancella quando tutti i capitoli sono pronti o il libro viene eliminato.
 */
export const bookFileParts = pgTable(
  'book_file_parts',
  {
    bookId: uuid('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    /** Copia del proprietario del libro: la policy non deve leggere `books`. */
    userId: uuid('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    part: integer('part').notNull(),
    data: bytea('data').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.bookId, t.part] }),
    // 13 parti da 4 MB coprono il limite di 50 MB della copia sul server.
    check('book_file_parts_part_check', sql`part between 0 and 12`),
    check('book_file_parts_data_check', sql`octet_length(data) between 1 and 4194304`),
    index('book_file_parts_user_idx').on(t.userId),
    pgPolicy('book_file_parts_select_own', {
      for: 'select',
      to: authenticatedRole,
      using: sql`${t.userId} = ${authUid}`,
    }),
  ],
).enableRLS();
