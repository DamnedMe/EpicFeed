import { expect, test, type Page } from '@playwright/test';
import { ORIGIN, serveHarness } from './serve';

/**
 * Modalità desktop (M9): con finestra larga e mouse il feed ha la barra in
 * alto, il pannello della lezione a sinistra (richiudibile) e *Chiedi a
 * Claude* a destra; i tasti prendono il posto dei gesti.
 */
serveHarness();

const slide = (page: Page) => page.locator('section.ef-slide:not([inert])');
const panel = (page: Page) => page.getByRole('complementary', { name: 'Lezione' });

/** Apre il feed e chiude l'elenco dei tasti mostrato alla prima apertura. */
async function open(page: Page) {
  await page.goto(ORIGIN);
  await expect(page.getByRole('dialog', { name: 'Tasti' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Tasti' })).toHaveCount(0);
}

test('su un computer il feed ha barra in alto, pannello della lezione e Chiedi a Claude', async ({
  page,
}) => {
  await open(page);
  await expect(page.getByRole('navigation', { name: 'Sezioni' }).getByRole('link')).toHaveText([
    'Feed',
    'Lezioni',
    'Ripasso',
    'Libri',
    'Io',
  ]);
  await expect(panel(page).getByText('Linked Lists', { exact: true })).toBeVisible();
  await expect(panel(page).getByRole('link', { name: 'Guarda sul portale' })).toBeVisible();
  await expect(panel(page).getByText('Scheda 1 di')).toBeVisible();
  const ask = page.getByRole('complementary', { name: 'Chiedi a Claude' });
  await expect(ask.getByText('La domanda va in coda per Claude Desktop')).toBeVisible();
  // Il tasto C porta il cursore nella domanda.
  await page.keyboard.press('c');
  await expect(ask.locator('textarea')).toBeFocused();
  await page.screenshot({ path: 'test-results/desktop-feed.png' });
});

test('il pannello della lezione si chiude con [ e resta chiuso', async ({ page }) => {
  await open(page);
  const toggle = panel(page).getByRole('button', { name: /pannello della lezione/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('[');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(panel(page).getByText('Linked Lists', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(panel(page).getByText('Linked Lists', { exact: true })).toBeVisible();
});

test('le domande si rispondono da tastiera: numeri e frecce', async ({ page }) => {
  await open(page);
  const mc = slide(page).getByText('Which is the first node of a linked list?');
  for (let i = 0; i < 8 && !(await mc.isVisible()); i += 1) {
    await page.keyboard.press('j');
    await page.waitForTimeout(250);
  }
  await expect(mc).toBeVisible();
  await page.keyboard.press('2');
  await expect(slide(page).getByRole('status')).toContainText('The head is the starting point.');
  await page.keyboard.press('j');
  await expect(slide(page).getByText('True or false?')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(slide(page).getByRole('status')).toContainText('Correct! False.');
});

test('in Io la disposizione si può forzare sul telefono', async ({ page }) => {
  await open(page);
  await page.goto(`${ORIGIN}/profile`);
  await page
    .getByRole('group', { name: 'Disposizione' })
    .getByRole('button', { name: 'Telefono' })
    .click();
  await page.goto(ORIGIN);
  await expect(page.getByRole('complementary', { name: 'Lezione' })).toHaveCount(0);
  await expect(page.locator('.ef-nav')).toBeVisible();
});

test('il lettore dei libri ha i capitoli a sinistra e Chiedi e Pagina a destra', async ({
  page,
}) => {
  const book = `${ORIGIN}/library/80000000-0000-4000-8000-0000000000aa`;
  await page.goto(`${book}/read?seed=1`);
  const slide = page.locator('.ef-slide:not([inert])');
  await expect(slide.getByRole('heading', { name: 'Heap binari' })).toBeVisible();
  const side = page.getByRole('complementary', { name: 'Libro' });
  await expect(side.getByRole('button', { name: /Heap binari/ })).toHaveAttribute(
    'aria-current',
    'true',
  );
  const right = page.getByRole('complementary', { name: 'Chiedi e Pagina' });
  await expect(right.getByRole('button', { name: 'Chiedi' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Sul passaggio Pagina mostra il paragrafo a destra, senza aprire fogli.
  await page.keyboard.press('j');
  await expect(slide.getByText('dalla lettura')).toBeVisible();
  await page.keyboard.press('j');
  await expect(slide.getByText('Is a heap always complete?')).toBeVisible();
  await page.keyboard.press('j');
  await expect(slide.getByText('Passaggio 1 di 2')).toBeVisible();
  await slide.getByRole('button', { name: 'Pagina' }).click();
  await expect(page.getByRole('dialog', { name: 'Pagina' })).toHaveCount(0);
  await expect(right.getByRole('button', { name: 'Pagina' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(right.locator('mark')).toHaveText('Un heap binario è un albero quasi completo.');
  await page.screenshot({ path: 'test-results/desktop-reader.png' });

  // Un clic sul capitolo lo apre; [ chiude il pannello.
  await side.getByRole('button', { name: /Heapsort/ }).click();
  await expect(slide.getByRole('heading', { name: 'Heapsort' })).toBeVisible();
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
  });
  await page.keyboard.press('[');
  await expect(side.getByRole('button', { name: /pannello del libro/ })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

test('Ripasso, Libri e Io hanno la barra in alto al posto di quella in basso', async ({ page }) => {
  for (const path of ['/review', '/library', '/profile']) {
    await page.goto(`${ORIGIN}${path}`);
    await expect(page.getByRole('navigation', { name: 'Sezioni' })).toBeVisible();
    await expect(page.locator('.ef-nav'), path).toHaveCount(0);
  }
  await page.screenshot({ path: 'test-results/desktop-profile.png' });
});

test('su un computer il corso si sceglie dal pannello della lezione', async ({ page }) => {
  await open(page);
  // Con il pannello aperto il corso sta lì, non nella barra del feed.
  await expect(
    page.locator('.ef-hud').getByRole('button', { name: /scegli il corso/ }),
  ).toHaveCount(0);
  await panel(page)
    .getByRole('button', { name: /scegli il corso/ })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Cosa studi oggi?' });
  await sheet.getByRole('button', { name: /Web Development/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(panel(page).getByRole('button', { name: /Web Development: scegli/ })).toBeVisible();
  // Chiuso il pannello, il corso torna nella barra.
  await page.keyboard.press('[');
  await expect(page.locator('.ef-hud').getByRole('button', { name: /scegli il corso/ })).toHaveText(
    'WD',
  );
});
