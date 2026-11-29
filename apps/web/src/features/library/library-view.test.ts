import { describe, expect, it } from 'vitest';
import { booksWaiting, fileDetail, formatBytes, progressCaption } from './library-view';

describe('testi della libreria', () => {
  it('descrive l’avanzamento del libro', () => {
    expect(progressCaption({ ready: 0, total: 4, failed: 0, status: 'new' })).toBe(
      'nuovo · da elaborare',
    );
    expect(progressCaption({ ready: 2, total: 4, failed: 0, status: 'processing' })).toBe(
      'cap. 2 di 4',
    );
    expect(progressCaption({ ready: 2, total: 4, failed: 1, status: 'processing' })).toBe(
      'cap. 2 di 4 · 1 da rifare',
    );
    expect(progressCaption({ ready: 4, total: 4, failed: 0, status: 'ready' })).toBe('pronto');
  });

  it('mostra formato, pagine e dimensione', () => {
    expect(fileDetail({ format: 'pdf', pageCount: 312 })).toBe('PDF · 312 P.');
    expect(fileDetail({ format: 'epub', pageCount: null })).toBe('EPUB');
    expect(formatBytes(300)).toBe('1 KB');
    expect(formatBytes(4.24 * 1024 * 1024)).toBe('4,2 MB');
  });

  it('conta i libri che aspettano Claude Desktop', () => {
    expect(
      booksWaiting([
        { progress: { ready: 1, total: 2, failed: 0, status: 'processing' } },
        { progress: { ready: 2, total: 2, failed: 0, status: 'ready' } },
      ]),
    ).toBe(1);
  });
});
