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
