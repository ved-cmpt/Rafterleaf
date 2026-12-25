import type { Page } from '@playwright/test';
import { approveVersion1, expect, openReview, test } from './fixtures';

const events = (page: Page) => page.getByRole('main').getByRole('listitem');

async function resetClearsEverything(page: Page) {
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await expect(page.getByRole('main').getByText('Demo reset. All changes were cleared.')).toBeVisible();
  await expect(page.getByRole('row', { name: /WO-1042/ })).toContainText('Delivery expected four days late');
  await expect(page.getByRole('row', { name: /WO-1042/ })).not.toContainText('Follow-up');
  await expect(page.getByRole('radio', { name: 'Alex, coordinator' })).toBeChecked();
  await page.getByRole('link', { name: 'History' }).click();
  await expect(events(page)).toHaveCount(1);
  await page.getByRole('link', { name: 'Report', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Waiting for review: 2. Show the records' })).toBeVisible();
  await expect(page.getByText('simulated PO-318 date change')).toHaveCount(0);
  await page.getByRole('link', { name: 'Review', exact: true }).click();
  await expect(page.getByText('Nothing has been submitted yet.')).toBeVisible();
}

test('a date that changes after submission stops the approval until a new version is prepared', async ({ page }) => {
  await openReview(page);
  await page.getByRole('button', { name: 'Simulate: move PO-318 from May 21 to May 26' }).click();
  await expect(page.getByText('PO-318 now expects delivery on May 26')).toBeVisible();
  await approveVersion1(page);

  await expect(page.getByRole('heading', { name: 'Not approved: WO-1042, version 1 is out of date' })).toBeFocused();
  await expect(page.getByRole('row', { name: 'Expected May 21 May 26' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  await expect(page.getByText('FU-1042')).toHaveCount(0);
  const evidence = page.getByRole('region', { name: 'Evidence', exact: true });
  await expect(evidence.getByRole('row', { name: /PO-318 Pump seal kit May 17 May 21/ })).toBeVisible();
  await page.getByRole('button', { name: 'Open source: PO-318, Deliveries row 8, after the change' }).click();
  await expect(evidence.getByRole('row', { name: /PO-318 Pump seal kit May 17 May 26/ })).toBeVisible();

  await page.getByRole('link', { name: 'Switch to Alex and prepare version 2' }).click();
  await page.getByRole('button', { name: 'Prepare version 2' }).click();
  await expect(page.getByLabel('Request to receiving')).toHaveValue(/May 26/);
  await expect(page.getByRole('heading', { name: 'Changes since version 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Submit version 2 for review' }).click();
  await page.getByRole('button', { name: 'Switch to Jo and review' }).click();
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await page.getByRole('button', { name: 'Approve version 2' }).click();
  await expect(page.getByText('FU-1042')).toBeVisible();

  await page.getByRole('link', { name: 'See the history' }).click();
  await expect(events(page).filter({ hasText: 'Demo simulated a date change on PO-318' })).toContainText('from May 21 to May 26');
  await expect(events(page).filter({ hasText: 'Jo could not approve version 1' })).toHaveCount(1);
  await resetClearsEverything(page);
});

test('a lost reply is retried without creating a second follow-up', async ({ page }) => {
  await openReview(page);
  await page.getByRole('checkbox', { name: /Simulate: lose the reply after approval/ }).check();
  await approveVersion1(page);
  await expect(page.getByRole('heading', { name: 'No reply: WO-1042, version 1' })).toBeFocused();
  await expect(page.getByText('The follow-up may or may not be saved.')).toBeVisible();
  await expect(page.getByText('FU-1042')).toHaveCount(0);

  await page.getByRole('button', { name: 'Retry the save' }).click();
  await expect(page.getByText('Attempt 2 found the follow-up from attempt 1 already saved. No second one was created.')).toBeVisible();
  await page.getByRole('link', { name: 'See the history' }).click();
  await expect(page.getByText('Recorded follow-ups: FU-1042 for WO-1042.')).toBeVisible();
  await expect(events(page).filter({ hasText: 'Attempt 1: no reply came back (simulated)' })).toHaveCount(1);
  await expect(events(page).filter({ hasText: 'Attempt 2: found FU-1042 already saved' })).toHaveCount(1);
  await resetClearsEverything(page);
});
