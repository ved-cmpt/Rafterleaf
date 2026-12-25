import { defineConfig, devices } from '@playwright/test';

/** Set PREVIEW_PORT to run beside another copy. */
const PORT = process.env.PREVIEW_PORT ?? '4173';
const URL = `http://127.0.0.1:${PORT}`;

/** Runs against the production build, so build first. */
export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  outputDir: 'test-results/public',
  use: { ...devices['Desktop Chrome'], baseURL: URL, viewport: { width: 1440, height: 900 } },
  webServer: { command: `npm run preview -- --strictPort --port ${PORT}`, url: URL, reuseExistingServer: false },
});
