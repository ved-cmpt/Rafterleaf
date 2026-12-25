import { defineConfig, devices } from '@playwright/test';

const URL = 'http://127.0.0.1:4173';

/** Runs against the production build, so build first. */
export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], baseURL: URL, viewport: { width: 1440, height: 900 } },
  webServer: { command: 'npm run preview -- --strictPort', url: URL, reuseExistingServer: false },
});
