import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asUser, createTestDatabase } from '../src/testing.js';

// Libri personali (M7): area privata, ogni studente vede solo i propri.
const anna = '0a0a0a0a-0000-4000-8000-00000000000a';
const bruno = '0b0b0b0b-0000-4000-8000-00000000000b';

let db: PGlite;
let annaBook: string;

/** Inserisce un libro PDF e ne restituisce l'id. */
async function insertBook(user: string, fingerprint: string): Promise<string> {
  const result = await db.query<{ id: string }>(
    `insert into books (user_id, title, format, mode, clip_length, language, page_count, file_bytes, fingerprint)
     values ($1, 'Algoritmi in pratica', 'pdf', 'study', 'short', 'it', 312, 1000, $2) returning id`,
    [user, fingerprint],
  );
  return result.rows[0]?.id ?? '';
}

beforeAll(async () => {
  db = await createTestDatabase();
  await db.exec(`insert into auth.users (id) values ('${anna}'), ('${bruno}')`);
  annaBook = await insertBook(anna, 'a'.repeat(64));
  await insertBook(bruno, 'b'.repeat(64));
  await db.query(
    `insert into book_chapters (book_id, user_id, position, title, page_start, page_end)
     values ($1, $2, 0, 'Introduzione', 1, 20)`,
    [annaBook, anna],
  );
  await db.query(`insert into book_covers (book_id, user_id, data) values ($1, $2, '\\xffd8ff')`, [
    annaBook,
    anna,
  ]);
});

afterAll(async () => {
  await db.close();
});

describe('Libri: area privata', () => {
  it('ognuno vede solo i propri libri e capitoli', async () => {
    const books = (user: string) => asUser(db, user, (q) => q(`select user_id from books`));
    const chapters = (user: string) =>
      asUser(db, user, (q) => q(`select user_id from book_chapters`));
    expect(await books(anna)).toEqual([{ user_id: anna }]);
    expect(await books(bruno)).toEqual([{ user_id: bruno }]);
    expect(await chapters(anna)).toEqual([{ user_id: anna }]);
    expect(await chapters(bruno)).toEqual([]);
    const covers = (user: string) => asUser(db, user, (q) => q(`select user_id from book_covers`));
    expect(await covers(anna)).toEqual([{ user_id: anna }]);
    expect(await covers(bruno)).toEqual([]);
    await expect(asUser(db, null, (q) => q(`select * from books`))).rejects.toThrow(
      /permission denied/,
    );
  });

  it.each([
    `update books set title = 'x'`,
    `delete from books`,
    `update book_chapters set status = 'error'`,
    `delete from book_covers`,
    `insert into books (user_id, title, format, mode, clip_length, language, file_bytes, fingerprint) values ('${anna}', 't', 'epub', 'read', 'short', 'en', 1, '${'c'.repeat(64)}')`,
  ])('scrittura negata dal client: %s', async (statement) => {
    await expect(asUser(db, anna, (q) => q(statement))).rejects.toThrow(/permission denied/);
  });
});

describe('Libri: integrità', () => {
  it('copertina non vuota e al massimo 300 KB', async () => {
    await expect(
      db.query(`update book_covers set data = ''::bytea where book_id = $1`, [annaBook]),
    ).rejects.toThrow(/book_covers_data_check/);
    await expect(
      db.query(
        `update book_covers set data = decode(repeat('ab', 307201), 'hex') where book_id = $1`,
        [annaBook],
      ),
    ).rejects.toThrow(/book_covers_data_check/);
  });

  it('un file una volta sola per studente', async () => {
    await expect(insertBook(anna, 'a'.repeat(64))).rejects.toThrow(/books_user_fingerprint_key/);
  });

  it('pagine solo per il PDF e impronta valida', async () => {
    await expect(
      db.query(
        `insert into books (user_id, title, format, mode, clip_length, language, file_bytes, fingerprint)
         values ($1, 't', 'pdf', 'study', 'short', 'it', 1, $2)`,
        [anna, 'd'.repeat(64)],
      ),
    ).rejects.toThrow(/books_page_count_check/);
    await expect(insertBook(anna, 'XYZ')).rejects.toThrow(/books_fingerprint_check/);
  });

  it('feed presente solo nei capitoli pronti', async () => {
    await expect(
      db.query(`update book_chapters set status = 'ready' where book_id = $1`, [annaBook]),
    ).rejects.toThrow(/book_chapters_feed_check/);
    await expect(
      db.query(
        `insert into book_chapters (book_id, user_id, position, title, page_start, page_end, href)
         values ($1, $2, 1, 'Doppio', 1, 2, 'c.xhtml')`,
        [annaBook, anna],
      ),
    ).rejects.toThrow(/book_chapters_location_check/);
  });

  it('cancellare il libro cancella i capitoli', async () => {
    const book = await insertBook(anna, 'e'.repeat(64));
    await db.query(
      `insert into book_chapters (book_id, user_id, position, title, href) values ($1, $2, 0, 'Uno', 'c1.xhtml')`,
      [book, anna],
    );
    await db.query(`delete from books where id = $1`, [book]);
    const left = await db.query(`select 1 from book_chapters where book_id = $1`, [book]);
    expect(left.rows).toEqual([]);
  });
});
