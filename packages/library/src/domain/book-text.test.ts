import { describe, expect, it } from 'vitest';
import { chaptersFromOutline, guessLanguage } from './book-text.js';

describe('chaptersFromOutline', () => {
  it('ogni capitolo va fino alla pagina prima del successivo', () => {
    expect(
      chaptersFromOutline(
        [
          { title: 'A', page: 3 },
          { title: 'B', page: 3 },
          { title: 'C', page: 9 },
        ],
        20,
      ),
    ).toEqual([
      { position: 0, title: 'A', pageStart: 3, pageEnd: 3, included: true },
      { position: 1, title: 'B', pageStart: 3, pageEnd: 8, included: true },
      { position: 2, title: 'C', pageStart: 9, pageEnd: 20, included: true },
    ]);
  });
});

describe('guessLanguage', () => {
  it('riconosce la lingua dalle parole frequenti', () => {
    expect(guessLanguage('Il nodo della lista che non ha un successivo è per questo la coda')).toBe(
      'it',
    );
    expect(guessLanguage('Der Baum ist nicht leer und die Wurzel hat ein Kind')).toBe('de');
    expect(guessLanguage('12345')).toBe('en');
  });
});
