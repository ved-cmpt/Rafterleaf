import type { Page } from '@playwright/test';
import { approveVersion1, expect, fits, openReview, test } from './fixtures';

const steps = (page: Page) => page.getByRole('main').getByRole('listitem');
const toHistory = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'History' }).click();

async function sendBackAndApproveVersion2(page: Page) {
  await openReview(page);
  await page.getByRole('button', { name: 'Send back', exact: true }).click();
  await page.getByLabel('What should Alex change?').fill('Ask which carrier has the kit.');
  await page.getByRole('button', { name: 'Send version 1 back' }).click();
  await page.getByRole('link', { name: 'Continue as Alex and revise' }).click();
  await page.getByRole('button', { name: 'Prepare version 2' }).click();
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await page.getByRole('button', { name: 'Continue as Jo' }).click();
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await page.getByRole('button', { name: 'Approve version 2' }).click();
  await page.getByRole('link', { name: 'See the history' }).click();
}

test('the history starts with the records and leads to the first task', async ({ page }) => {
  await page.goto('/#/history');
  await expect(steps(page)).toHaveCount(1);
  await expect(steps(page)).toContainText('Demo loaded the sample records');
  await expect(page.getByText('A reset or a reload clears this demo.')).toBeVisible();
  await expect(page.getByText('Simulated clock')).toBeVisible();
  await page.getByRole('link', { name: 'Work through WO-1042' }).click();
  await expect(page).toHaveURL(/#\/orders\/WO-1042$/);
});

test('every step is kept with who, what, when and why, until a reset', async ({ page }) => {
  await sendBackAndApproveVersion2(page);
  await expect(steps(page)).toHaveCount(8);
  await expect(steps(page).nth(4)).toContainText('Jo returned version 1');
  await expect(steps(page).nth(4)).toContainText('Ask which carrier has the kit.');
  await expect(steps(page).nth(4).locator('time')).toHaveText('9:04 a.m.');
  await expect(steps(page).nth(7)).toContainText('Jo approved version 2');
  await expect(page.getByText('Recorded follow-ups: FU-1042 for WO-1042.')).toBeVisible();
  await expect(steps(page).nth(7).getByRole('link', { name: 'WO-1042' })).toHaveAttribute('href', '#/orders/WO-1042');

  await page.getByRole('button', { name: /Switch person/ }).filter({ visible: true }).click();
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await toHistory(page);
  await expect(steps(page)).toHaveCount(1);
  await expect(page.getByText(/^Recorded follow-ups/)).toHaveCount(0);
});

test('refused and simulated steps are kept too', async ({ page }) => {
  await openReview(page);
  await page.getByText('Try a problem').click();
  await page.getByRole('button', { name: /^Move PO-318/ }).click();
  await approveVersion1(page);
  await toHistory(page);
  await expect(steps(page).filter({ hasText: 'Demo simulated a date change on PO-318' })).toContainText('from May 21 to May 26');
  const refused = steps(page).filter({ hasText: 'Jo could not approve version 1' });
  await expect(refused).toHaveCount(1);
  await expect(refused.locator('.tile')).toHaveClass(/red/);
});

test('a reload clears the history, as the page says', async ({ page }) => {
  await openReview(page);
  await toHistory(page);
  await expect(steps(page)).toHaveCount(4);
  await page.reload();
  await expect(steps(page)).toHaveCount(1);
});

test('history: fits every width and has no accessibility violations', async ({ page }) => {
  await page.goto('/#/history');
  await fits(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await sendBackAndApproveVersion2(page);
  await fits(page);
});
