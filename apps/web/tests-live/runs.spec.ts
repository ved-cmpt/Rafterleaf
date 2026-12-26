import type { Page } from '@playwright/test';
import { expect, fitsAndIsAccessible, test } from './fixtures';

const label = (page: Page) => page.getByRole('region', { name: 'Search and data label' });

async function openRuns(page: Page) {
  await page.goto('/#/live');
  await page.getByRole('button', { name: 'Start a live workspace' }).click();
  await expect(label(page)).toContainText('Live server, expires');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'AI runs' }).click();
  await expect(page).toHaveURL(/#\/live\/runs$/);
}

test('recorded AI runs open inside live mode, and the built-in demo leads back', async ({ page }) => {
  await openRuns(page);
  await expect(label(page)).toContainText('Recorded AI runs');
  await expect(page.getByRole('button', { name: 'Live server Leave' })).toBeVisible();
  await page.getByRole('link', { name: /^What must a delivery follow-up include\?/ }).click();
  await expect(page).toHaveURL(/#\/live\/runs\/revision-rc07$/);
  await expect(page.getByRole('heading', { name: 'What must a delivery follow-up include?' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Live server Leave' })).toBeVisible();

  // The recordings cite the built-in records, whatever is in the workspace.
  await page.getByRole('button', { name: 'Open source: RC-07 rev 2, page 2, clause 4' }).first().click();
  const panel = page.getByRole('region', { name: 'Source record' });
  await expect(panel.locator('mark')).toHaveCount(1);
  await page.keyboard.press('Escape');

  await page.getByRole('link', { name: 'Guided case in the built-in demo' }).click();
  await expect(page).toHaveURL(/#\/cases\/revision-rc07$/);
  await expect(label(page)).toContainText('Sample responses');
  await page.getByRole('link', { name: 'Demo data Open live' }).click();
  await expect(label(page)).toContainText('Live server, expires');
});

test('an unknown run shows the not-found page inside the workspace', async ({ page }) => {
  await openRuns(page);
  await page.goto('/#/live/runs/something-else');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
});

test('live AI runs: fits every width and has no accessibility violations', async ({ page }) => {
  await openRuns(page);
  await fitsAndIsAccessible(page);
});
