import { defineConfig, devices } from '@playwright/test';

/**
 * Test del feed sui telefoni (M3, ADR 0015) e sul computer (M9). Girano sul
 * banco di prova di `e2e/harness` (servito con `page.route`, senza server)
 * con le dimensioni e il tocco di un iPhone e di un Android, e con finestra
 * larga e mouse per la modalità desktop, in Chromium.
 */
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { trace: 'off' },
  projects: [
    {
      name: 'iphone',
      testIgnore: 'desktop.spec.ts',
      use: { ...devices['iPhone 13'], browserName: 'chromium' },
    },
    { name: 'android', testIgnore: 'desktop.spec.ts', use: { ...devices['Pixel 7'] } },
    // Modalità desktop (M9): finestra larga e mouse.
    {
      name: 'desktop',
      testMatch: 'desktop.spec.ts',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
});
