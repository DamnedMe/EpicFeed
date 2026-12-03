import { createHash } from 'node:crypto';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { downloadBookFile, safeFileName, saveBookCopy } from './server-copy.js';

const MB = 1024 * 1024;
const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');

describe('copia del file dal server (ADR 0027)', () => {
  it('scarica le parti in ordine e controlla l’impronta', async () => {
    const data = new Uint8Array(9 * MB).map((_, index) => index % 251);
    const parts: number[] = [];
    const result = await downloadBookFile(
      { fileBytes: data.byteLength, fingerprint: sha(data) },
      (part) => {
        parts.push(part);
        return Promise.resolve(data.subarray(part * 4 * MB, (part + 1) * 4 * MB));
      },
    );
    expect(parts).toEqual([0, 1, 2]);
    expect(sha(result)).toBe(sha(data));
  });

  it('rifiuta un file diverso o troncato', async () => {
    const data = new Uint8Array([1, 2, 3]);
    await expect(
      downloadBookFile({ fileBytes: 3, fingerprint: 'a'.repeat(64) }, () => Promise.resolve(data)),
    ).rejects.toThrow('non corrisponde');
    await expect(
      downloadBookFile({ fileBytes: 4, fingerprint: sha(data) }, () => Promise.resolve(data)),
    ).rejects.toThrow('non corrisponde');
  });

  it('salva nella cartella dei libri senza sovrascrivere un altro file', async () => {
    const folder = join(await mkdtemp(join(tmpdir(), 'ef-books-')), 'Libri');
    const book = { title: 'Aperture dirette: manuale/guida?', format: 'pdf' as const };
    const first = await saveBookCopy(folder, book, new Uint8Array([1]));
    expect(first).toBe(join(folder, 'Aperture dirette manuale guida.pdf'));
    // Stesso contenuto: riusa il file.
    expect(await saveBookCopy(folder, book, new Uint8Array([1]))).toBe(first);
    // Contenuto diverso con lo stesso nome: nuovo file.
    await writeFile(first, new Uint8Array([9]));
    const second = await saveBookCopy(folder, book, new Uint8Array([2]));
    expect(second).toBe(join(folder, 'Aperture dirette manuale guida (2).pdf'));
    expect([...(await readFile(second))]).toEqual([2]);
  });

  it('crea nomi validi su Windows', () => {
    expect(safeFileName('  ...  ')).toBe('Libro');
    expect(safeFileName('Reti: TCP/IP.')).toBe('Reti TCP IP');
  });
});
