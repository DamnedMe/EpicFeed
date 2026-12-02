import { describe, expect, it } from 'vitest';
import { loadFeedMarks, markFeedMove, saveFeedMarks } from './feed-marks';
import type { KeyValueStore } from './storage';
import { readValue, STORAGE_KEYS, writeValue } from './storage';
import * as z from 'zod';

function memoryStore(): KeyValueStore {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

const position = (store: KeyValueStore) =>
  readValue(STORAGE_KEYS.position('dsa'), z.string(), null as string | null, store);

describe('punti del feed da sincronizzare', () => {
  it('aprire il feed senza muoversi non crea un punto da sincronizzare', () => {
    const store = memoryStore();
    writeValue(STORAGE_KEYS.position('dsa'), 'l1:c1', store);
    expect(loadFeedMarks(store)).toEqual({});
  });

  it('dopo uno spostamento il punto parte con posizione, avanzamento e data', () => {
    const store = memoryStore();
    writeValue(STORAGE_KEYS.position('dsa'), 'l9:c3', store);
    writeValue(
      STORAGE_KEYS.progress('dsa'),
      { furthest: 'l9:c3', lessons: { l9: 'l9:c3' } },
      store,
    );
    markFeedMove('dsa', new Date('2026-12-02T15:00:00.000Z'), store);
    expect(loadFeedMarks(store)).toEqual({
      dsa: {
        position: 'l9:c3',
        furthest: 'l9:c3',
        lessons: { l9: 'l9:c3' },
        updatedAt: '2026-12-02T15:00:00.000Z',
      },
    });
  });

  it("il punto dell'altro dispositivo vince solo se è più recente", () => {
    const store = memoryStore();
    writeValue(STORAGE_KEYS.position('dsa'), 'l1:c1', store);
    const phone = {
      dsa: {
        position: 'l9:c3',
        furthest: 'l9:c3',
        lessons: {},
        updatedAt: '2026-12-02T15:00:00.000Z',
      },
    };
    // PC mai mosso: si prende il punto del telefono.
    expect(saveFeedMarks(phone, store)).toEqual(['dsa']);
    expect(position(store)).toBe('l9:c3');
    // PC mosso dopo: resta il suo.
    writeValue(STORAGE_KEYS.position('dsa'), 'l10:c1', store);
    markFeedMove('dsa', new Date('2026-12-02T16:00:00.000Z'), store);
    expect(saveFeedMarks(phone, store)).toEqual([]);
    expect(position(store)).toBe('l10:c1');
  });
});
