import { describe, expect, it } from 'vitest';
import { optionOrder } from './option-order';

describe('optionOrder', () => {
  it('è una permutazione stabile per la stessa domanda', () => {
    const order = optionOrder('lesson:quiz:q-1', 4);
    expect([...order].sort()).toEqual([0, 1, 2, 3]);
    expect(optionOrder('lesson:quiz:q-1', 4)).toEqual(order);
  });

  it('lascia stare vero/falso e le domande con una sola opzione', () => {
    expect(optionOrder('x', 2)).toEqual([0, 1]);
    expect(optionOrder('x', 1)).toEqual([0]);
  });

  it('sparge la risposta giusta su tutte le posizioni', () => {
    // La risposta giusta è sempre la seconda opzione: dopo il mescolamento
    // deve finire in ogni posizione con frequenza simile.
    const counts = [0, 0, 0, 0];
    for (let i = 0; i < 4000; i += 1) {
      const position = optionOrder(`q-${String(i)}`, 4).indexOf(1);
      counts[position] = (counts[position] ?? 0) + 1;
    }
    for (const count of counts) expect(count).toBeGreaterThan(850);
  });
});
