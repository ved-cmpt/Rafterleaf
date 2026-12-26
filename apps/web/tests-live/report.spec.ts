import type { Page } from '@playwright/test';
import { expect, fitsAndIsAccessible, press, test } from './fixtures';
import { menuLink, startWorkspace } from './review-flow';

const REPORT = '**/api/v1/reports/weekly';
const rows = (page: Page) => page.locator('.deliveries-rows > li');

test('the report comes from the API with its week, records and sources', async ({ page }) => {
  await startWorkspace(page);
  await menuLink(page, 'History').click();
  const reply = page.waitForResponse((r) => r.url().endsWith('/reports/weekly') && r.request().method() === 'GET');
  await menuLink(page, 'Deliveries').click();
  const report = (await (await reply).json()) as Record<string, { count: number; orderIds: string[] }>;
  await expect(page.getByText('May 17 to 23, 2027, as of May 18 on a simulated clock')).toBeVisible();
  const groups = { received: 'Received this week', forecastLate: 'Expected late', noExpectedDate: 'No date', waitingForReview: 'Needs document review' };
  for (const [key, label] of Object.entries(groups)) {
    const { count, orderIds } = report[key] ?? { count: -1, orderIds: [] };
    const card = page.getByRole('region', { name: label });
    await expect(card.getByRole('link', { name: `${label}: ${count}. Show the records` })).toBeVisible();
    await expect(card.getByRole('listitem')).toHaveCount(count);
    for (const [i, id] of orderIds.entries()) {
      await expect(card.getByRole('listitem').nth(i)).toContainText(id);
      await expect(card.getByRole('listitem').nth(i).getByRole('link')).toHaveAttribute('href', `#/live/orders/${id}`);
    }
  }
  expect(report.received?.orderIds).toEqual(['WO-1043']);
  expect(report.waitingForReview?.orderIds).toEqual(['WO-1045', 'WO-1048']);
  await expect(rows(page).filter({ hasText: 'WO-1042' })).toContainText('needed May 17, expected May 21, 4 days late');

  await press(page, 'Open source: PO-318, Deliveries row 8');
  await expect(page.getByRole('region', { name: 'Source record' }).locator('.cited')).toContainText('Pump seal kit');
  await press(page, 'Close source');

  await page.getByRole('link', { name: 'Needs document review: 2. Show the records' }).click();
  await expect(page.getByRole('heading', { name: 'Needs document review' })).toBeFocused();
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole('link', { name: 'Show all groups' }).click();
  await expect(page.getByRole('heading', { name: 'No date' })).toBeVisible();
});

test('a server that falls asleep during work is explained, and a page can be tried again', async ({ page }) => {
  await startWorkspace(page);
  await menuLink(page, 'History').click();
  await expect(page.getByText('started the workspace')).toBeVisible();
  await page.route(REPORT, () => undefined);
  await menuLink(page, 'Deliveries').click();
  await expect(page.getByText('Loading from the live server.')).toBeVisible();
  await expect(page.getByText('Still waiting for the live server. It may have gone to sleep')).toBeVisible();
  await page.unroute(REPORT);
  await menuLink(page, 'History').click();
  await page.route(REPORT, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.continue()
      : route.fulfill({
          status: 503,
          headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Retry-After', 'Retry-After': '5' },
          json: { code: 'unavailable', message: 'x', traceId: 'test', fields: [] },
        }),
  );
  await menuLink(page, 'Deliveries').click();
  await expect(page.getByRole('alert')).toContainText('cannot reach its database');
  await page.unroute(REPORT);
  await press(page, 'Try again');
  await expect(page.getByRole('link', { name: /Show the records$/ })).toHaveCount(4);
});

test('live report: fits every width and has no accessibility violations', async ({ page }) => {
  await startWorkspace(page);
  await menuLink(page, 'Deliveries').click();
  await expect(rows(page).first()).toBeVisible();
  await fitsAndIsAccessible(page);
});
