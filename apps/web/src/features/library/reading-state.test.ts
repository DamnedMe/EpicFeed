import { describe, expect, it } from 'vitest';
import { advancePosition, lastRead, readPercent } from './reading-state';

const now = new Date('2026-11-29T12:00:00.000Z');

describe('reading-state', () => {
  it('advancePosition ricorda l’elemento e i capitoli finiti', () => {
    const first = advancePosition(undefined, 0, 'b:0:idea', false, now);
    expect(first).toEqual({
      chapter: 0,
      key: 'b:0:idea',
      done: [],
      updatedAt: now.toISOString(),
    });
    const end = advancePosition(first, 0, 'b:0:end', true, now);
    const again = advancePosition(advancePosition(end, 2, 'b:2:end', true, now), 1, 'x', true, now);
    expect(again.done).toEqual([0, 1, 2]);
    expect(advancePosition(again, 2, 'b:2:end', true, now).done).toEqual([0, 1, 2]);
  });

  it('readPercent sui capitoli inclusi', () => {
    expect(readPercent(undefined, 4)).toBe(0);
    const position = { chapter: 0, key: 'k', done: [0], updatedAt: now.toISOString() };
    expect(readPercent(position, 0)).toBe(0);
    expect(readPercent(position, 4)).toBe(25);
    expect(readPercent({ ...position, done: [0, 1, 2] }, 2)).toBe(100);
  });

  it('lastRead sceglie il più recente tra i libri ancora in libreria', () => {
    const a = { chapter: 1, key: 'a', done: [], updatedAt: '2026-11-29T10:00:00.000Z' };
    const b = { chapter: 2, key: 'b', done: [], updatedAt: '2026-11-29T11:00:00.000Z' };
    expect(lastRead({ a, b }, new Set(['a', 'b']))?.bookId).toBe('b');
    expect(lastRead({ a, b }, new Set(['a']))?.bookId).toBe('a');
    expect(lastRead({ a }, new Set())).toBeNull();
  });
});
