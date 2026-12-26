import type { Page } from '@playwright/test';
import { expect, fits, submitFollowUp, test } from './fixtures';
import { clickOn, tabAndPress } from './steps';

const rows = (page: Page) => page.getByRole('table', { name: 'Work orders' }).locator('tbody').getByRole('row');
const tab = (page: Page, name: string) => page.getByRole('group', { name: 'Show' }).getByRole('button', { name, exact: true });
const said = (page: Page) => page.getByRole('region', { name: 'Work order list' }).getByRole('status');

test('search and filters narrow the list and recover from no match', async ({ page }) => {
  await page.goto('/#/orders');
  await expect(rows(page)).toHaveCount(10);
  await expect(said(page)).toHaveText('10 work orders shown');
  await expect(tab(page, 'All 10')).toHaveAttribute('aria-pressed', 'true');
  await tab(page, 'Needs attention 4').click();
  await expect(tab(page, 'Needs attention 4')).toHaveAttribute('aria-pressed', 'true');
  await expect(rows(page)).toHaveCount(4);
  await page.getByRole('searchbox').fill('po-318');
  await expect(rows(page)).toHaveCount(1);
  await expect(said(page)).toHaveText('1 work order shown');
  await page.getByRole('searchbox').fill('zzz');
  await expect(page.getByRole('heading', { name: 'No work orders match' })).toBeVisible();
  await expect(said(page)).toHaveText('0 work orders shown');
  await page.getByRole('button', { name: 'Show all work orders' }).click();
  await expect(rows(page)).toHaveCount(10);
  await expect(page.getByRole('searchbox')).toHaveValue('');
});

test('every tab shows as many orders as it says', async ({ page }) => {
  await page.goto('/#/orders');
  const counts = { All: 10, 'Needs attention': 4, 'Waiting on materials': 2, 'Delivery received': 5, 'No equipment tag': 1 };
  for (const [name, n] of Object.entries(counts)) {
    await tab(page, `${name} ${n}`).click();
    await expect(rows(page), name).toHaveCount(n);
  }
  await expect(rows(page)).toContainText('WO-1042');
  await expect(rows(page).getByText('Missing')).toBeVisible();
});

test('the search finds an order by its number, title, purchase order and tag', async ({ page }) => {
  await page.goto('/#/orders');
  for (const text of ['wo-1044', 'valve act', 'PO-319', 'v-307']) {
    await page.getByRole('searchbox').fill(text);
    await expect(rows(page), text).toHaveCount(1);
    await expect(rows(page)).toContainText('WO-1044');
  }
});

test('a click anywhere on a row opens the order, through one link', async ({ page }) => {
  await page.goto('/#/orders');
  const row = rows(page).filter({ hasText: 'WO-1044' });
  await expect(row.getByRole('link')).toHaveCount(1);
  await clickOn(page, row.getByText('V-307'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Install valve actuator');
});

test('a row shows the follow-up and the confirmed tag', async ({ page }) => {
  await page.goto('/#/orders');
  await expect(rows(page).filter({ hasText: 'WO-1042' })).not.toContainText('Follow-up');
  await submitFollowUp(page);
  await page.goto('/#/orders');
  const row = rows(page).filter({ hasText: 'WO-1042' });
  await expect(row).toContainText('Follow-up: waiting');
  await expect(row).toContainText('P-204');
  await expect(row).toContainText('4 days late');
  await expect(row).not.toContainText('Missing');
  await expect(tab(page, 'No equipment tag 0')).toBeVisible();
});

test('the list fits every width and has no accessibility violations', async ({ page }) => {
  await submitFollowUp(page);
  await page.goto('/#/orders');
  await fits(page);
});

test('the list with no match fits every width', async ({ page }) => {
  await page.goto('/#/orders');
  await page.getByRole('searchbox').fill('zzz');
  await fits(page);
});

test('phones show cards that keep the names of their columns', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/orders');
  await expect(page.getByRole('columnheader')).toHaveCount(6);
  const row = rows(page).filter({ hasText: 'WO-1042' });
  await expect(row.getByText('4 days late')).toBeVisible();
  await expect(row.getByText('Missing')).toBeVisible();
  await clickOn(page, row.getByText('4 days late'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Replace pump seal');
});

test('every link on the list leads to a real page', async ({ page }) => {
  await page.goto('/#/orders');
  const links = await page.locator('a[href^="#/"]').evaluateAll((all) => [...new Set(all.map((a) => a.getAttribute('href')))]);
  expect(links.length).toBeGreaterThan(9);
  for (const href of links) {
    await page.goto(`/${href}`);
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Page not found');
  }
});

test('an order can be found and opened with the keyboard alone', async ({ page }) => {
  await page.goto('/#/orders');
  await tabAndPress(page, tab(page, 'Needs attention 4'));
  await expect(rows(page)).toHaveCount(4);
  await tabAndPress(page, page.getByRole('link', { name: 'Install valve actuator WO-1044' }));
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Install valve actuator');
});
