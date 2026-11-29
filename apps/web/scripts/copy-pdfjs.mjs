// Copia il worker di pdf.js dal pacchetto npm in `public/pdfjs/<versione>/`
// (ADR 0022): il foglio *Nuovo libro* legge i PDF nel browser e il worker va
// servito dal nostro dominio (CSP `worker-src 'self'`, niente CDN).
// Gira prima di `next dev` e `next build`; la cartella non va in git.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const source = dirname(require.resolve('pdfjs-dist/package.json'));
const { version } = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
const root = join(here, '..', 'public', 'pdfjs');
const target = join(root, version);
const FILE = 'pdf.worker.min.mjs';

if (existsSync(join(target, FILE))) {
  console.log(`Worker di pdf.js ${version} già presente.`);
} else {
  // Le versioni vecchie non servono più: la cartella contiene solo quella corrente.
  rmSync(root, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  copyFileSync(join(source, 'build', FILE), join(target, FILE));
  console.log(`Worker di pdf.js ${version} copiato in public/pdfjs/${version}/.`);
}
