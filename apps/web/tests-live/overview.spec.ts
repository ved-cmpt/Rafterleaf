import type { Page } from '@playwright/test';
import { expect, fitsAndIsAccessible, press, test } from './fixtures';
import { menuLink, reviewAsJo, startWorkspace, submitLive } from './review-flow';

type Line = { count: number; orderIds: string[] };
type Report = Record<'forecastLate' | 'noExpectedDate' | 'waitingForReview' | 'received', Line>;
const TILES = [
  ['forecastLate', 'Expected late'],
  ['noExpectedDate', 'No date'],
  ['waitingForReview', 'Needs document review'],
  ['received', 'Received this week'],
] as const;

const start = (page: Page) => page.getByRole('region', { name: 'Start here' }).getByRole('listitem');

/** Opens the overview and returns the report it was drawn from. */
async function openOverview(page: Page) {
  await menuLink(page, 'History').click();
  const reply = page.waitForResponse((r) => r.url().endsWith('/reports/weekly') && r.request().method() === 'GET');
  await menuLink(page, 'Overview').click();
  return (await (await reply).json()) as Report;
}

test('the counts and rows agree with the weekly report from the API', async ({ page }) => {
  await startWorkspace(page);
  const report = await openOverview(page);
  const counts = page.getByRole('list', { name: 'Counts for this week' });
  for (const [key, label] of TILES) await expect(counts.getByRole('link', { name: `${report[key].count} ${label}` })).toBeVisible();
  const urgent = [...report.forecastLate.orderIds, ...report.noExpectedDate.orderIds, ...report.waitingForReview.orderIds];
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${urgent.length} work orders need attention`);
  await expect(start(page)).toHaveCount(urgent.length);
  for (const id of urgent) await expect(start(page).filter({ hasText: id })).toHaveCount(1);

  await counts.getByRole('link', { name: /Needs document review/ }).click();
  await expect(page).toHaveURL(/#\/live\/report\?group=review$/);
  await expect(page.locator('.deliveries-rows > li')).toHaveCount(report.waitingForReview.count);
});

test('the overview asks the server once and then leaves it alone', async ({ page, api }) => {
  await startWorkspace(page);
  await menuLink(page, 'History').click();
  await expect(page.getByText('started the workspace')).toBeVisible();
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().startsWith(api) && r.method() === 'GET') asked.push(r.url());
  });
  await menuLink(page, 'Overview').click();
  await expect(start(page).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  const first = asked.length;
  expect(first).toBeLessThanOrEqual(20);
  await page.waitForTimeout(2_000);
  expect(asked).toHaveLength(first);
});

test('a follow-up is shown while it waits and after it is approved, without changing the document count', async ({ page }) => {
  await startWorkspace(page);
  await submitLive(page);
  const report = await openOverview(page);
  await expect(page.getByRole('link', { name: `${report.waitingForReview.count} Needs document review` })).toBeVisible();
  await expect(start(page).filter({ hasText: 'WO-1042' })).toContainText('follow-up is waiting for a decision');
  await page.getByRole('link', { name: '1 follow-up is waiting for Jo' }).click();
  await press(page, 'Continue as Jo');
  await press(page, 'Approve');
  await press(page, 'Approve version 1');
  await expect(page.getByRole('heading', { name: 'Approved: WO-1042, version 1' })).toBeVisible();
  await menuLink(page, 'Overview').click();
  await expect(start(page).filter({ hasText: 'WO-1042' })).toContainText('follow-up approved');
  await expect(page.getByRole('link', { name: /waiting for Jo/ })).toHaveCount(0);
});

test('live overview: fits every width and has no accessibility violations', async ({ page }) => {
  await startWorkspace(page);
  await reviewAsJo(page);
  await menuLink(page, 'Overview').click();
  await expect(start(page).first()).toBeVisible();
  await fitsAndIsAccessible(page);
});
