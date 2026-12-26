import type { Page } from '@playwright/test';
import { approveVersion1, expect, openReview, test } from './fixtures';

const events = (page: Page) => page.getByRole('main').getByRole('listitem');

const tryAProblem = (page: Page) => page.locator('summary').filter({ hasText: 'Try a problem' }).click();

async function resetClearsEverything(page: Page) {
  await page.getByRole('button', { name: /Switch person/ }).click();
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Demo reset. All changes were cleared.' })).toHaveCount(1);
  await expect(page.getByRole('main').getByRole('link', { name: /Pump seal kit is expected 4 days late/ })).toContainText('equipment tag missing');
  await expect(page.getByRole('button', { name: /Switch person/ })).toContainText('Alex');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await nav.getByRole('link', { name: 'Work orders' }).click();
  const row = page.getByRole('row', { name: /WO-1042/ });
  await expect(row).toContainText('4 days late');
  await expect(row).not.toContainText(/Approved|Waiting(?! on)/);
  await nav.getByRole('link', { name: 'History' }).click();
  await expect(events(page)).toHaveCount(1);
  await nav.getByRole('link', { name: 'Deliveries' }).click();
  await expect(page.getByRole('main').locator('a[href="#/orders/WO-1042"]').first()).toBeVisible();
  await expect(page.getByText(/simulated PO-318 date change/)).toHaveCount(0);
  await nav.getByRole('link', { name: 'Review', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Nothing is waiting for a decision' })).toBeVisible();
}

test('a date that changes after submission stops the approval until a new version is prepared', async ({ page }) => {
  await openReview(page);
  await tryAProblem(page);
  await page.getByRole('button', { name: 'Move PO-318 from May 21 to May 26' }).click();
  await expect(page.getByText(/PO-318 now expects delivery on May 26/)).toBeVisible();
  await approveVersion1(page);

  await expect(page.getByRole('heading', { name: 'Not approved: WO-1042, version 1 is out of date' })).toBeFocused();
  await expect(page.getByRole('row', { name: 'Expected May 21 May 26' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  await expect(page.getByRole('main').getByText(/FU-1042/)).toHaveCount(0);
  const evidence = page.getByRole('region', { name: 'Source record' });
  await expect(evidence.getByRole('row', { name: /318 Pump seal kit May 17 May 21/ })).toBeVisible();
  await page.getByRole('button', { name: 'Open source: PO-318 changed, Deliveries row 8' }).click();
  await expect(evidence.getByRole('row', { name: /318 Pump seal kit May 17 May 26/ })).toBeVisible();

  await page.getByRole('link', { name: 'Continue as Alex and prepare version 2' }).click();
  await page.getByRole('button', { name: 'Prepare version 2' }).click();
  await expect(page.getByLabel('Request to receiving')).toHaveValue(/May 26/);
  await expect(page.getByRole('heading', { name: 'Changes since version 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await page.getByRole('button', { name: 'Continue as Jo' }).click();
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await page.getByRole('button', { name: 'Approve version 2' }).click();
  await expect(page.getByText(/FU-1042/).first()).toBeVisible();

  await page.getByRole('link', { name: 'See the history' }).click();
  await expect(events(page).filter({ hasText: 'Demo simulated a date change on PO-318' })).toContainText('from May 21 to May 26');
  await expect(events(page).filter({ hasText: 'Jo could not approve version 1' })).toHaveCount(1);
  await resetClearsEverything(page);
});

test('a lost reply is retried without creating a second follow-up', async ({ page }) => {
  await openReview(page);
  await tryAProblem(page);
  await page.getByRole('checkbox', { name: /Lose the reply after approval/ }).check();
  await approveVersion1(page);
  await expect(page.getByRole('heading', { name: 'No reply: WO-1042, version 1' })).toBeFocused();
  await expect(page.getByText('The follow-up may or may not be saved.')).toBeVisible();
  await expect(page.getByRole('main').getByText(/FU-1042/)).toHaveCount(0);

  await page.getByRole('button', { name: 'Retry the save' }).click();
  await expect(page.getByText('Attempt 2 found the follow-up from attempt 1 already saved. No second one was created.')).toBeVisible();
  await page.getByRole('link', { name: 'See the history' }).click();
  await expect(page.getByText('Recorded follow-ups: FU-1042 for WO-1042.')).toBeVisible();
  await expect(events(page).filter({ hasText: 'Attempt 1: no reply came back (simulated)' })).toHaveCount(1);
  await expect(events(page).filter({ hasText: 'Attempt 2: found FU-1042 already saved' })).toHaveCount(1);
  await resetClearsEverything(page);
});
