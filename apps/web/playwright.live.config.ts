import { defineConfig, devices } from '@playwright/test';

const SITE_PORT = process.env.PREVIEW_PORT ?? '4181';
const API_PORT = process.env.API_PORT ?? '8020';
const SITE = `http://127.0.0.1:${SITE_PORT}`;
const API = `http://127.0.0.1:${API_PORT}`;

/** The site against the real API and PostgreSQL. Both are started here; the database server is not. */
export default defineConfig<{ api: string }>({
  testDir: 'tests-live',
  fullyParallel: true,
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], baseURL: SITE, viewport: { width: 1440, height: 900 }, api: API },
  outputDir: 'test-results/live',
  // One test changes a delivery that every workspace shares, so it runs when the others are done.
  projects: [
    { name: 'live', testIgnore: 'record-change.spec.ts' },
    { name: 'record change', testMatch: 'record-change.spec.ts', dependencies: ['live'] },
  ],
  webServer: [
    {
      command: 'uv run --no-sync python live_test_api.py',
      cwd: '../../server',
      url: `${API}/health/ready`,
      env: { PORT: API_PORT, RAFTERLEAF_ALLOWED_ORIGINS: SITE },
      timeout: 60_000,
      reuseExistingServer: false,
    },
    {
      command: `npm run build -- --outDir dist-live && npm run preview -- --outDir dist-live --strictPort --port ${SITE_PORT}`,
      url: SITE,
      env: { VITE_API_URL: API },
      timeout: 60_000,
      reuseExistingServer: false,
    },
  ],
});
