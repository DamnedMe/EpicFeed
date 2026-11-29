/**
 * Ritrova sul PC il file di un libro aggiunto dall'app (ADR 0022, scelta 1):
 * l'app salva solo l'impronta SHA-256, il server MCP cerca un file con la
 * stessa dimensione e la stessa impronta nelle cartelle solite. Il percorso
 * trovato resta in un indice locale (`books.json`), così la ricerca si fa
 * una volta sola per libro.
 */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, extname, join } from 'node:path';

/** Cosa serve per riconoscere il file. */
export interface BookIdentity {
  readonly id: string;
  readonly fingerprint: string;
  readonly fileBytes: number;
}

/** Profondità massima delle sottocartelle esplorate. */
const MAX_DEPTH = 3;

/** File esaminati al massimo in una ricerca (per non bloccare Claude Desktop). */
const MAX_FILES = 5000;

/**
 * Cartelle in cui cercare, nell'ordine: la cartella dei libri di EpicFeed,
 * Documenti, Download e Scrivania.
 *
 * @param home - Cartella dell'utente.
 * @returns I percorsi.
 */
export function defaultBookFolders(home: string = homedir()): string[] {
  return [
    join(home, 'Documents', 'EpicFeed', 'Libri'),
    join(home, 'Documents'),
    join(home, 'Downloads'),
    join(home, 'Desktop'),
  ];
}

/**
 * Impronta SHA-256 di un file letto a pezzi (i libri possono pesare decine di MB).
 *
 * @param path - Percorso del file.
 * @returns L'impronta in esadecimale.
 */
export function hashFile(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => {
        resolve(hash.digest('hex'));
      })
      .on('error', reject);
  });
}

/** Ricerca dei file dei libri sul PC, con l'indice locale dei percorsi trovati. */
export class BookLocator {
  private readonly file: string;

  /**
   * @param dataDir - Cartella dei dati locali del server MCP.
   * @param folders - Cartelle in cui cercare.
   */
  constructor(
    dataDir: string,
    private readonly folders: readonly string[] = defaultBookFolders(),
  ) {
    this.file = join(dataDir, 'books.json');
  }

  /**
   * Ricorda dove sta il file di un libro (dopo `importa_libro` o una ricerca).
   *
   * @param bookId - Libro.
   * @param path - Percorso del file.
   */
  async remember(bookId: string, path: string): Promise<void> {
    const index = await this.load();
    index[bookId.toLowerCase()] = path;
    await mkdir(dirname(this.file), { recursive: true });
    const temp = `${this.file}.tmp`;
    await writeFile(temp, JSON.stringify(index, null, 2), 'utf8');
    await rename(temp, this.file);
  }

  /**
   * Trova il file del libro: prima il percorso ricordato, poi un percorso
   * indicato dallo studente, poi le cartelle solite.
   *
   * @param book - Id, impronta e dimensione.
   * @param hint - Percorso indicato dallo studente, se c'è.
   * @returns Il percorso, oppure `null`.
   */
  async find(book: BookIdentity, hint?: string): Promise<string | null> {
    const remembered = (await this.load())[book.id.toLowerCase()];
    for (const candidate of [remembered, hint]) {
      if (candidate && (await this.matches(candidate, book))) {
        if (candidate !== remembered) await this.remember(book.id, candidate);
        return candidate;
      }
    }
    let seen = 0;
    for (const folder of this.folders) {
      for await (const path of this.walk(folder, 0)) {
        seen += 1;
        if (seen > MAX_FILES) return null;
        if (await this.matches(path, book)) {
          await this.remember(book.id, path);
          return path;
        }
      }
    }
    return null;
  }

  /** `true` se il file ha la dimensione e l'impronta del libro. */
  private async matches(path: string, book: BookIdentity): Promise<boolean> {
    const info = await stat(path).catch(() => null);
    if (!info?.isFile() || info.size !== book.fileBytes) return false;
    return (await hashFile(path).catch(() => '')) === book.fingerprint;
  }

  /** PDF ed EPUB di una cartella e delle sottocartelle, fino a {@link MAX_DEPTH}. */
  private async *walk(folder: string, depth: number): AsyncGenerator<string> {
    const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const full = join(folder, entry.name);
      if (entry.isFile() && ['.pdf', '.epub'].includes(extname(entry.name).toLowerCase()))
        yield full;
      else if (entry.isDirectory() && depth < MAX_DEPTH) yield* this.walk(full, depth + 1);
    }
  }

  /** Legge l'indice; un file mancante o rovinato vale come indice vuoto. */
  private async load(): Promise<Record<string, string>> {
    try {
      const parsed: unknown = JSON.parse(await readFile(this.file, 'utf8'));
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
    } catch {
      return {};
    }
  }
}
