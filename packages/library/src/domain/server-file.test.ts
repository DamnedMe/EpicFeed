import { describe, expect, it } from 'vitest';
import {
  SERVER_FILE_LIMITS,
  checkFilePart,
  filePartBytes,
  filePartCount,
  fitsOnServer,
} from './server-file.js';

const MB = 1024 * 1024;

describe('copia del file sul server', () => {
  it('divide il file in parti da 4 MB con l’ultima più corta', () => {
    const size = 9 * MB + 5;
    expect(filePartCount(size)).toBe(3);
    expect(filePartBytes(size, 0)).toBe(4 * MB);
    expect(filePartBytes(size, 2)).toBe(MB + 5);
    expect(filePartCount(10)).toBe(1);
  });

  it('accetta file fino a 50 MB', () => {
    expect(fitsOnServer(SERVER_FILE_LIMITS.fileBytes)).toBe(true);
    expect(fitsOnServer(SERVER_FILE_LIMITS.fileBytes + 1)).toBe(false);
    expect(filePartCount(SERVER_FILE_LIMITS.fileBytes)).toBeLessThanOrEqual(13);
  });

  it('rifiuta parti fuori elenco, di dimensione sbagliata o di file troppo grandi', () => {
    expect(() => {
      checkFilePart(6 * MB, 1, 2 * MB);
    }).not.toThrow();
    expect(() => {
      checkFilePart(6 * MB, 2, MB);
    }).toThrow(expect.objectContaining({ code: 'INVALID_POSITION' }) as Error);
    expect(() => {
      checkFilePart(6 * MB, 0, MB);
    }).toThrow(expect.objectContaining({ code: 'INVALID_CONTENT' }) as Error);
    expect(() => {
      checkFilePart(60 * MB, 0, 4 * MB);
    }).toThrow(expect.objectContaining({ code: 'LIMIT_REACHED' }) as Error);
  });
});
