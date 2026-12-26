import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, fits, openReview, submitFollowUp, test } from './fixtures';

const rows = (page: Page) => page.locator('.deliveries-rows > li');
const toReport = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Deliveries' }).click();

test('every count opens exactly that many matching records', async ({ page }) => {
  await page.goto('/#/report');
  await expect(page.getByText('May 17 to 23, 2027, as of May 18 on a simulated clock')).toBeVisible();
  const expected = { 'Received this week': ['WO-1043'], 'Expected late': ['WO-1042'], 'No date': ['WO-1044'], 'Needs review': ['WO-1045', 'WO-1048'] };
  for (const [group, orders] of Object.entries(expected)) {
    await page.getByRole('link', { name: `${group}: ${orders.length}. Show the records` }).click();
    await expect(page.getByRole('heading', { name: group })).toBeFocused();
    await expect(rows(page)).toHaveCount(orders.length);
    for (const [i, id] of orders.entries()) await expect(rows(page).nth(i)).toContainText(id);
    await page.getByRole('link', { name: 'Show all groups' }).click();
    await expect(page.getByRole('heading', { name: group })).toBeFocused();
  }
  await expect(rows(page)).toHaveCount(5);
});

test('each record shows its dates, its source and its work order', async ({ page }) => {
  await page.goto('/#/report');
  const late = rows(page).filter({ hasText: 'WO-1042' });
  await expect(late).toContainText('needed May 17, expected May 21, 4 days late');
  await expect(rows(page).filter({ hasText: 'WO-1044' })).toContainText('needed May 19, no expected date');
  await expect(rows(page).filter({ hasText: 'WO-1043' })).toContainText('needed May 17, received May 17, on time');
  await expect(rows(page).filter({ hasText: 'WO-1045' })).toContainText('no approved document on file');
  await expect(rows(page).filter({ hasText: 'WO-1048' })).toContainText('two current instructions disagree');

  const cite = late.getByRole('button', { name: 'Open source: PO-318, Deliveries row 8' });
  await cite.click();
  const source = page.getByRole('region', { name: 'Source record' });
  await expect(source.getByRole('row', { name: /8 \(cited row\) 318 Pump seal kit May 17 May 21 blank/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(cite).toBeFocused();
  await late.getByRole('link').click();
  await expect(page).toHaveURL(/#\/orders\/WO-1042$/);
});

test('what each group counts is explained behind a toggle', async ({ page }) => {
  await page.goto('/#/report');
  await page.getByText('What each group counts').click();
  await expect(page.getByText('nothing received, and the expected date is after the required date. Either date falls in this week.')).toBeVisible();
});

test('a submitted follow-up joins the review count', async ({ page }) => {
  await submitFollowUp(page);
  await toReport(page);
  await page.getByRole('link', { name: 'Needs review: 3. Show the records' }).click();
  await expect(page.getByText('follow-up version 1 is waiting for a decision')).toBeVisible();
});

test('the CSV holds the records on screen', async ({ page }) => {
  const save = async (name: string) => {
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name }).click();
    const file = await waiting;
    expect(file.suggestedFilename()).toBe('cedar-yard-week-2027-05-17.csv');
    return (await readFile(await file.path(), 'utf8')).replace('\uFEFF', '').trimEnd().split('\r\n');
  };
  await page.goto('/#/report');
  const all = await save('Download CSV');
  expect(all).toHaveLength(6);
  expect(all.join('\n')).toContain('"PO-318@v1:Deliveries:8"');
  await page.goto('/#/report/late');
  expect(await save('Download these records')).toHaveLength(2);
});

test('the report shows the simulated date change and says so', async ({ page }) => {
  await openReview(page);
  await page.getByText('Try a problem').click();
  await page.getByRole('button', { name: /^Move PO-318/ }).click();
  await toReport(page);
  await expect(page.getByText('This report includes the simulated PO-318 date change.')).toBeVisible();
  await expect(rows(page).filter({ hasText: 'WO-1042' }).first()).toContainText(/expected May 26, 9 days late/);
});

test('the printed report leaves out the controls and keeps the demo label', async ({ page }) => {
  await page.goto('/#/report');
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: 'Print' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Download CSV' })).toBeHidden();
  await expect(page.getByRole('banner')).toBeHidden();
  await expect(page.getByText('Demo with sample responses and fictional data')).toBeVisible();
  await expect(rows(page)).toHaveCount(5);
  for (const row of await rows(page).all()) await expect(row).toBeVisible();
});

test('a group that does not exist is not found', async ({ page }) => {
  await page.goto('/#/report/nothing');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
});

test('the report also fits a phone before the web font arrives', async ({ page }) => {
  // Never answering the font request keeps the fallback font on screen.
  await page.route('**/*.woff2', () => undefined);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/#/report', { waitUntil: 'commit' });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => [...document.fonts].some((f) => f.status === 'loaded'))).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

const VIEWS: Record<string, (page: Page) => Promise<unknown>> = {
  'all groups': (page) => page.goto('/#/report'),
  'one group': (page) => page.goto('/#/report/review'),
  'a source open': async (page) => {
    await page.goto('/#/report');
    await page.getByRole('button', { name: /^Open source: PO-318/ }).click();
  },
};
for (const [name, open] of Object.entries(VIEWS)) {
  test(`report, ${name}: fits every width and has no accessibility violations`, async ({ page }) => {
    await open(page);
    await fits(page);
  });
}
