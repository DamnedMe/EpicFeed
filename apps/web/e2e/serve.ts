import { readFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { expect, test } from '@playwright/test';

/**
 * Banco di prova servito con `page.route`, senza server: pagine e file da
 * `e2e/.harness`, con la stessa CSP di produzione per gli stili (niente
 * `style` in linea). Ogni test fallisce se la pagina scrive errori.
 */
const ROOT = join(import.meta.dirname, '.harness');
export const ORIGIN = 'http://epicfeed.test';
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.zip': 'application/zip',
};
/** Pagine dell'app servite dal banco di prova. */
const PAGES: Record<string, string> = {
  '/': 'index.html',
  '/profile': 'profile.html',
  '/profile/assistant': 'assistant.html',
  '/review': 'review.html',
  '/library': 'library.html',
};

/**
 * File della pagina per un indirizzo, come la sceglierebbe il server dai
 * cookie del dispositivo: senza copia della materia il feed ha l'anteprima,
 * senza chiave il Ripasso chiede la password.
 */
function pageFile(path: string, cookie: string): string {
  const has = (name: string) => new RegExp(`(^|; )${name}=1`).test(cookie);
  if (path === '/' && has('ef-feed-copy')) return 'index-copy.html';
  if (path === '/review' && has('ef-sync-key')) return 'review-key.html';
  if (path.startsWith('/library/')) return 'book.html';
  return PAGES[path] ?? path;
}
/** Fornitori dell'assistente, chiamati dal browser come in produzione (`src/proxy.ts`). */
const PROVIDERS =
  'https://generativelanguage.googleapis.com https://api.anthropic.com https://api.openai.com';
const CSP = `default-src 'self'; script-src 'self'; style-src 'self' 'nonce-e2e-nonce'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self' ${PROVIDERS}`;
/** CSP del worker dei test Python, come in produzione (`next.config.ts`). */
const WORKER_CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'";

/** Copertina finta servita al posto di quella salvata. */
const COVER =
  '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="3"><rect width="2" height="3" fill="#1f3a5f"/></svg>';

/**
 * Serve il banco di prova a ogni test del file e controlla che non ci siano
 * errori nella pagina.
 */
export function serveHarness(): void {
  let problems: string[] = [];

  test.beforeEach(async ({ page }) => {
    problems = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text());
    });
    await page.route(`${ORIGIN}/**`, async (route) => {
      const path = new URL(route.request().url()).pathname;
      // Copertine dei libri: le chiede il tag <img>, non fetch (simulata nel banco dei Libri).
      if (/^\/api\/books\/[\w-]+\/cover$/.test(path)) {
        return route.fulfill({ status: 200, body: COVER, contentType: 'image/svg+xml' });
      }
      const file = normalize(join(ROOT, pageFile(path, route.request().headers().cookie ?? '')));
      if (!file.startsWith(ROOT) || !existsSync(file)) return route.fulfill({ status: 404 });
      return route.fulfill({
        status: 200,
        body: readFileSync(file),
        contentType: TYPES[extname(file)] ?? 'application/octet-stream',
        headers: { 'Content-Security-Policy': path === '/python-worker.js' ? WORKER_CSP : CSP },
      });
    });
  });

  test.afterEach(() => {
    expect(problems).toEqual([]);
  });
}
