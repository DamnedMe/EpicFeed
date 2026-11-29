import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BookLocator, defaultBookFolders, hashFile } from './locator.js';

const bookId = '30000000-0000-4000-8000-000000000003';
const content = Buffer.from('%PDF-1.4 libro di prova');
const identity = {
  id: bookId,
  fingerprint: createHash('sha256').update(content).digest('hex'),
  fileBytes: content.length,
};

/** Cartella temporanea con un libro in una sottocartella e un file simile ma diverso. */
async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'epicfeed-locator-'));
  const books = join(root, 'Documents', 'corsi', 'dsa');
  await mkdir(books, { recursive: true });
  await mkdir(join(root, '.nascosta'), { recursive: true });
  await writeFile(join(root, '.nascosta', 'libro.pdf'), content);
  await writeFile(join(books, 'altro.pdf'), Buffer.from('%PDF-1.4 libro di provX'));
  await writeFile(join(books, 'note.txt'), content);
  await writeFile(join(books, 'Libro.PDF'), content);
  return { root, path: join(books, 'Libro.PDF'), data: join(root, 'data') };
}

describe('BookLocator', () => {
  it('trova il file per dimensione e impronta e lo ricorda', async () => {
    const { root, path, data } = await setup();
    const locator = new BookLocator(data, [join(root, 'manca'), root]);
    expect(await locator.find(identity)).toBe(path);
    const index = JSON.parse(await readFile(join(data, 'books.json'), 'utf8')) as Record<
      string,
      string
    >;
    expect(index[bookId]).toBe(path);
    // La seconda volta usa l'indice, anche senza cartelle in cui cercare.
    expect(await new BookLocator(data, []).find(identity)).toBe(path);
  });

  it('usa il percorso indicato dallo studente e lo ricorda', async () => {
    const { path, data } = await setup();
    const locator = new BookLocator(data, []);
    expect(await locator.find(identity, path)).toBe(path);
    expect(await locator.find(identity)).toBe(path);
  });

  it('non accetta un file diverso né un percorso inesistente', async () => {
    const { root, data } = await setup();
    const locator = new BookLocator(data, []);
    expect(await locator.find(identity, join(root, 'Documents', 'corsi', 'dsa', 'altro.pdf'))).toBe(
      null,
    );
    expect(await locator.find(identity, join(root, 'nessuno.pdf'))).toBeNull();
    expect(await locator.find({ ...identity, fileBytes: 1 })).toBeNull();
  });

  it('considera vuoto un indice rovinato', async () => {
    const { path, data } = await setup();
    await mkdir(data, { recursive: true });
    await writeFile(join(data, 'books.json'), 'non json');
    const locator = new BookLocator(data, []);
    expect(await locator.find(identity)).toBeNull();
    await locator.remember(bookId.toUpperCase(), path);
    expect(await locator.find(identity)).toBe(path);
  });
});

describe('supporto', () => {
  it('cerca nelle cartelle solite dell’utente', () => {
    expect(defaultBookFolders('/home/ada')).toEqual([
      join('/home/ada', 'Documents', 'EpicFeed', 'Libri'),
      join('/home/ada', 'Documents'),
      join('/home/ada', 'Downloads'),
      join('/home/ada', 'Desktop'),
    ]);
  });

  it('calcola l’impronta di un file', async () => {
    const { path } = await setup();
    expect(await hashFile(path)).toBe(identity.fingerprint);
    await expect(hashFile(`${path}.manca`)).rejects.toThrow();
  });
});
