import { describe, expect, it } from 'vitest';
import {
  progressPutSchema,
  progressResponseSchema,
  progressSnapshotSchema,
  PROGRESS_KDF,
} from './progress.js';

const valid = {
  kdf: PROGRESS_KDF,
  salt: `${'A'.repeat(22)}==`,
  iv: 'B'.repeat(16),
  ciphertext: 'C'.repeat(40),
};

describe('progressPutSchema', () => {
  it('accetta una copia cifrata con la versione di partenza', () => {
    expect(progressPutSchema.safeParse({ ...valid, baseRevision: null }).success).toBe(true);
    expect(progressPutSchema.safeParse({ ...valid, baseRevision: 3 }).success).toBe(true);
  });

  it('rifiuta campi non validi o in più', () => {
    for (const body of [
      { ...valid, baseRevision: 0 },
      { ...valid, salt: 'short', baseRevision: null },
      { ...valid, iv: '!'.repeat(16), baseRevision: null },
      { ...valid, ciphertext: 'x', baseRevision: null },
      { ...valid, kdf: 'MD5!', baseRevision: null },
      { ...valid, baseRevision: null, plaintext: 'no' },
    ]) {
      expect(progressPutSchema.safeParse(body).success).toBe(false);
    }
  });
});

describe('progressResponseSchema', () => {
  it('richiede la versione', () => {
    expect(progressResponseSchema.safeParse({ ...valid, revision: 2 }).success).toBe(true);
    expect(progressResponseSchema.safeParse(valid).success).toBe(false);
  });
});

describe('progressSnapshotSchema', () => {
  const base = { version: 1, answers: [], reviewDays: [], bestStreak: 0 };
  it('accetta le copie senza punti di lettura e quelle con i punti validi', () => {
    expect(progressSnapshotSchema.safeParse(base).success).toBe(true);
    const reading = {
      b1: { chapter: 2, key: 'b1:2:idea', done: [0, 1], updatedAt: '2026-11-29T10:00:00.000Z' },
    };
    expect(progressSnapshotSchema.safeParse({ ...base, reading }).success).toBe(true);
  });
  it('rifiuta punti di lettura non validi o troppi libri', () => {
    const bad = { b1: { chapter: -1, key: 'k', done: [], updatedAt: 'ieri' } };
    expect(progressSnapshotSchema.safeParse({ ...base, reading: bad }).success).toBe(false);
    const many = Object.fromEntries(
      Array.from({ length: 301 }, (_, i) => [
        `b${String(i)}`,
        { chapter: 0, key: 'k', done: [], updatedAt: '2026-11-29T10:00:00.000Z' },
      ]),
    );
    expect(progressSnapshotSchema.safeParse({ ...base, reading: many }).success).toBe(false);
  });
  it('accetta i punti del feed validi e rifiuta quelli senza data', () => {
    const feed = {
      dsa: {
        position: 'l9:c3',
        furthest: null,
        lessons: { l9: 'l9:c3' },
        updatedAt: '2026-12-02T15:00:00.000Z',
      },
    };
    expect(progressSnapshotSchema.safeParse({ ...base, feed }).success).toBe(true);
    const bad = { dsa: { position: 'l9:c3', furthest: null, lessons: {}, updatedAt: 'ieri' } };
    expect(progressSnapshotSchema.safeParse({ ...base, feed: bad }).success).toBe(false);
  });
});
