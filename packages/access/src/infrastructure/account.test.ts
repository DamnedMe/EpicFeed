import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@epicfeed/db';
import { setupTestDatabase as setup, TEST_USERS } from '@epicfeed/db/testing';
import { AccountDeletion } from './account.js';
import { ImportTokenService } from './import-tokens.js';
import { EVENT_RETENTION_MS, GenerationRateLimiter, ImportRateLimiter } from './rate-limiter.js';

const { anna, bruno } = TEST_USERS;

let pg: PGlite;
let db: Database;

beforeAll(async () => {
  ({ pg, db } = await setup());
});

afterAll(async () => {
  await pg.close();
});

/** Righe di una tabella per utente. */
async function rows(table: string, user: string): Promise<number> {
  const result = await pg.query<{ n: number }>(
    `select count(*)::int as n from ${table} where user_id = $1`,
    [user],
  );
  return result.rows[0]?.n ?? 0;
}

describe('registri di import e generazione', () => {
  it('a ogni nuova riga cancellano quelle oltre i 90 giorni, di tutti', async () => {
    let now = new Date('2026-08-01T10:00:00Z');
    const imports = new ImportRateLimiter(db, undefined, () => now);
    const generation = new GenerationRateLimiter(db, undefined, () => now);
    await imports.record(bruno, null, 1);
    await generation.record(bruno, 'read', null);

    now = new Date(now.getTime() + EVENT_RETENTION_MS - 1000);
    await imports.record(anna, null, 1);
    await generation.record(anna, 'save', null);
    expect(await rows('import_events', bruno)).toBe(1);

    now = new Date(now.getTime() + 2000);
    await imports.record(anna, null, 1);
    await generation.record(anna, 'save', null);
    expect(await rows('import_events', bruno)).toBe(0);
    expect(await rows('generation_events', bruno)).toBe(0);
    expect(await rows('import_events', anna)).toBe(2);
  });
});

describe('AccountDeletion', () => {
  it("cancella l'account e in cascata i suoi dati, non quelli degli altri", async () => {
    const tokens = new ImportTokenService(db);
    await tokens.issue(anna, 'PC');
    await tokens.issue(bruno, 'PC');
    const deletion = new AccountDeletion(db);

    expect(await deletion.delete(anna)).toBe(true);
    expect(await rows('api_tokens', anna)).toBe(0);
    expect(await rows('import_events', anna)).toBe(0);
    expect(await rows('generation_events', anna)).toBe(0);
    expect(await rows('api_tokens', bruno)).toBe(1);
    const users = await pg.query<{ id: string }>('select id from auth.users');
    expect(users.rows.map((row) => row.id)).toEqual([bruno]);

    expect(await deletion.delete(anna)).toBe(false);
  });
});
