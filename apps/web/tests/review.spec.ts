import type { Locator, Page } from '@playwright/test';
import { approveVersion1, expect, fits, openReview, submitFollowUp, test } from './fixtures';

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name });
const checks = (page: Page) => page.getByRole('list', { name: 'Checks' }).getByRole('listitem').filter({ has: page.locator('.cites') });
const toReview = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Review/ }).click();
const source = (page: Page) => page.getByRole('region', { name: 'Source record' });

const tryProblem = (page: Page) => page.getByText('Try a problem').click();
async function moveDate(page: Page) {
  await tryProblem(page);
  await press(page, 'Move PO-318 from May 21 to May 26');
}
async function loseReply(page: Page) {
  await tryProblem(page);
  await page.getByRole('checkbox', { name: /Lose the reply after approval/ }).check();
  await approveVersion1(page);
}
async function sendBack(page: Page, reason = 'Ask which carrier has the kit.') {
  await press(page, 'Send back');
  await page.getByLabel('What should Alex change?').fill(reason);
  await press(page, 'Send version 1 back');
}
/** A second follow-up, for an order that already has a tag. */
async function submitSecond(page: Page) {
  await page.goto('/#/orders/WO-1044');
  await press(page, 'Write the request');
  await press(page, 'Submit for approval');
}

test('nothing waits at first, and the page leads to a work order', async ({ page }) => {
  await page.goto('/#/review');
  await expect(heading(page, 'Nothing is waiting for a decision')).toBeVisible();
  await page.getByRole('link', { name: 'Open WO-1042' }).click();
  await expect(page).toHaveURL(/#\/orders\/WO-1042$/);
});

test('the author cannot decide, and the page says why', async ({ page }) => {
  await submitFollowUp(page);
  await toReview(page);
  await expect(heading(page, 'Alex asked receiving to confirm a delivery')).toBeVisible();
  await expect(page.getByText('WO-1042, version 1')).toBeVisible();
  await expect(page.getByText('Alex wrote this follow-up, so Alex cannot decide on it.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  await expect(page.getByText('Try a problem')).toHaveCount(0);
  await press(page, 'Continue as Jo');
  await expect(heading(page, 'Alex asked receiving to confirm a delivery')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
});

test('the request, the checks and their sources are beside the decision', async ({ page }) => {
  await openReview(page);
  const card = page.locator('.review-card');
  await expect(card.locator('.request')).toContainText('PO-318');
  await expect(card.locator('.request')).toContainText('P-204');
  await expect(card.locator('.request')).toContainText('Delivery expected four days late');
  await expect(card.locator('.request')).toContainText('Please confirm whether PO-318 (pump seal kit) will arrive on May 21');
  await expect(checks(page)).toHaveCount(3);
  await expect(checks(page).nth(0)).toContainText('Passed: Purchase order number is there');
  await expect(checks(page).nth(1)).toContainText('Passed: Equipment tag was confirmed by Alex');
  await expect(checks(page).nth(2)).toContainText('Passed: Source records have not changed');

  await expect(source(page).getByRole('row', { name: /8 \(cited row\) 318 Pump seal kit May 17 May 21 blank/ })).toBeVisible();
  const clause = page.getByRole('button', { name: 'Open source: RC-07 rev 3, page 2, clause 4' });
  await clause.click();
  await expect(source(page).getByRole('heading')).toBeFocused();
  await expect(source(page).locator('mark')).toHaveText('A delivery follow-up must include the purchase order number and equipment tag.');
  await page.keyboard.press('Escape');
  await expect(clause).toBeFocused();
  for (const name of ['Open source: P-204, Assets row 5', 'Open source: WO-1042, Orders row 5']) {
    await press(page, name);
    await expect(source(page).locator('.cited')).toHaveCount(1);
  }
});

test('approving asks once more, says what it does not do, and records one follow-up', async ({ page }) => {
  await openReview(page);
  await press(page, 'Approve');
  await expect(heading(page, 'Approve version 1?')).toBeFocused();
  await expect(page.getByText('It does not contact a supplier or authorize any work.')).toBeVisible();
  await press(page, 'Cancel');
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toBeFocused();
  await expect(page.getByText('FU-1042')).toHaveCount(0);
  await approveVersion1(page);
  await expect(heading(page, 'Approved: WO-1042, version 1')).toBeFocused();
  await expect(page.getByText('Follow-up FU-1042 is recorded in this demo. Nobody was contacted and no work was authorized.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  await page.getByRole('link', { name: 'See the history' }).click();
  await expect(page).toHaveURL(/#\/history$/);
});

test('sending back needs a reason, and version 2 is compared with version 1', async ({ page }) => {
  await openReview(page);
  await press(page, 'Send back');
  await expect(heading(page, 'Send version 1 back')).toBeFocused();
  await press(page, 'Send version 1 back');
  await expect(page.getByRole('alert')).toContainText('Give a reason');
  await page.getByLabel('What should Alex change?').fill('Ask which carrier has the kit.');
  await press(page, 'Send version 1 back');
  await expect(heading(page, 'Sent back: WO-1042, version 1')).toBeFocused();
  await expect(page.getByText('Ask which carrier has the kit.')).toBeVisible();

  await page.getByRole('link', { name: 'Continue as Alex and revise' }).click();
  await expect(page).toHaveURL(/#\/orders\/WO-1042$/);
  await press(page, 'Prepare version 2');
  // While version 2 is written, the last decision still shows.
  await toReview(page);
  await expect(heading(page, 'Sent back: WO-1042, version 1')).toBeVisible();
  await expect(page.getByText('Alex is writing version 2.')).toBeVisible();
  await page.getByRole('link', { name: 'Open WO-1042' }).click();
  await press(page, 'Submit for approval');
  await press(page, 'Continue as Jo');
  await expect(heading(page, 'Changes since version 1')).toBeVisible();
  await press(page, 'Approve');
  await press(page, 'Approve version 2');
  await expect(page.getByText('FU-1042')).toBeVisible();
});

test('a date that changes after submission turns a check red and stops the approval', async ({ page }) => {
  await openReview(page);
  await tryProblem(page);
  await expect(page.getByText('Simulations for this demo only, not on the live server.')).toBeVisible();
  await press(page, 'Move PO-318 from May 21 to May 26');
  await expect(heading(page, 'The delivery date changed')).toBeFocused();
  await expect(page.getByText('PO-318 now expects delivery on May 26')).toBeVisible();
  await expect(checks(page).nth(2)).toContainText('Failed: Source records changed after version 1');
  await expect(checks(page).nth(2)).toHaveClass(/failed/);
  await approveVersion1(page);

  await expect(heading(page, 'Not approved: WO-1042, version 1 is out of date')).toBeFocused();
  await expect(page.getByRole('row', { name: 'Expected May 21 May 26' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  await expect(page.getByText('FU-1042')).toHaveCount(0);
  await expect(source(page).getByRole('row', { name: /318 Pump seal kit May 17 May 21/ })).toBeVisible();
  await press(page, 'Open source: PO-318 changed, Deliveries row 8');
  await expect(source(page).getByRole('row', { name: /318 Pump seal kit May 17 May 26/ })).toBeVisible();

  await page.getByRole('link', { name: 'Continue as Alex and prepare version 2' }).click();
  await press(page, 'Prepare version 2');
  await press(page, 'Submit for approval');
  await press(page, 'Continue as Jo');
  await expect(page.locator('.request')).toContainText('May 26');
  await expect(heading(page, 'Changes since version 1')).toBeVisible();
  await expect(checks(page).nth(2)).toContainText('Passed: Source records have not changed');
  await press(page, 'Approve');
  await press(page, 'Approve version 2');
  await expect(page.getByText('FU-1042')).toBeVisible();
});

test('a lost reply is retried without creating a second follow-up', async ({ page }) => {
  await openReview(page);
  await loseReply(page);
  await expect(heading(page, 'No reply: WO-1042, version 1')).toBeFocused();
  await expect(page.getByText('The follow-up may or may not be saved.')).toBeVisible();
  await expect(page.getByText('FU-1042')).toHaveCount(0);

  await press(page, 'Retry the save');
  await expect(heading(page, 'Approved: WO-1042, version 1')).toBeFocused();
  await expect(page.getByText('Attempt 2 found the follow-up from attempt 1 already saved. No second one was created.')).toBeVisible();
  await page.getByRole('link', { name: 'See the history' }).click();
  await expect(page.getByText('Recorded follow-ups: FU-1042 for WO-1042.')).toBeVisible();
  const steps = page.getByRole('main').getByRole('listitem');
  await expect(steps.filter({ hasText: 'Attempt 1: no reply came back (simulated)' })).toHaveCount(1);
  await expect(steps.filter({ hasText: 'Attempt 2: found FU-1042 already saved' })).toHaveCount(1);
});

test('only the supervisor can retry a lost reply', async ({ page }) => {
  await openReview(page);
  await loseReply(page);
  await page.getByRole('button', { name: /Switch person/ }).filter({ visible: true }).click();
  await page.getByRole('group', { name: 'Profile menu' }).getByRole('button', { name: /^Alex/ }).click();
  await expect(page.getByRole('button', { name: 'Retry the save' })).toHaveCount(0);
  await press(page, 'Continue as Jo');
  await expect(page.getByRole('button', { name: 'Retry the save' })).toBeVisible();
});

test('several follow-ups are shown one at a time, and the ones that wait come first', async ({ page }) => {
  await openReview(page);
  await sendBack(page);
  await page.getByRole('link', { name: 'Continue as Alex and revise' }).click();
  await submitSecond(page);
  await toReview(page);
  const picker = page.getByRole('group', { name: 'Follow-ups' }).getByRole('button');
  await expect(picker).toHaveText([/^WO-1044\s*Waiting/, /^WO-1042\s*Sent back/]);
  await expect(page.locator('.review-card')).toHaveCount(1);
  await expect(heading(page, 'Alex asked receiving for a delivery date')).toBeVisible();
  // WO-1044 already has its tag, so nobody confirmed one.
  await expect(checks(page).nth(1)).toContainText('Equipment tag matches the work order');
  await picker.nth(1).click();
  await expect(heading(page, 'Sent back: WO-1042, version 1')).toBeVisible();

  // A decision keeps its follow-up on the page.
  await picker.nth(0).click();
  await press(page, 'Continue as Jo');
  // Only the purchase order with a second version can change.
  await tryProblem(page);
  await expect(page.getByRole('button', { name: /^Move / })).toHaveCount(0);
  await approveVersion1(page);
  await expect(heading(page, 'Approved: WO-1044, version 1')).toBeFocused();
});

test('a link can name the follow-up to open', async ({ page }) => {
  await submitFollowUp(page);
  await submitSecond(page);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Overview' }).click();
  await page.getByRole('region', { name: 'Start here' }).getByRole('link', { name: /WO-1044/ }).click();
  await expect(page.getByText('WO-1044, version 1')).toBeVisible();
});

test('a review can be decided with the keyboard alone', async ({ page }) => {
  const tab = async (target: Locator, key = 'Enter') => {
    await expect(target).toBeVisible();
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab');
      if (await target.evaluate((el) => el === document.activeElement)) {
        expect(await target.evaluate((el) => getComputedStyle(el).outlineStyle), 'focus is visible').not.toBe('none');
        await page.keyboard.press(key);
        return;
      }
    }
    throw new Error(`Could not reach ${target} with Tab`);
  };
  await openReview(page);
  await tab(page.locator('summary', { hasText: 'Try a problem' }));
  const lost = page.getByRole('checkbox', { name: /Lose the reply/ });
  await tab(lost, 'Space');
  await expect(lost).toBeChecked();
  await tab(page.getByRole('button', { name: 'Approve', exact: true }));
  await expect(heading(page, 'Approve version 1?')).toBeFocused();
  await tab(page.getByRole('button', { name: 'Approve version 1' }));
  await expect(heading(page, /^No reply: WO-1042/)).toBeFocused();
  await tab(page.getByRole('button', { name: 'Retry the save' }));
  await expect(heading(page, /^Approved: WO-1042/)).toBeFocused();
});

test('on a phone a source opens as a sheet and closes back to its button', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openReview(page);
  const cite = page.getByRole('button', { name: 'Open source: PO-318, Deliveries row 8' });
  await expect(source(page)).toBeHidden();
  await cite.click();
  await expect(source(page)).toBeVisible();
  await press(page, 'Close source');
  await expect(source(page)).toBeHidden();
  await expect(cite).toBeFocused();
});

const VIEWS: Record<string, (page: Page) => Promise<unknown>> = {
  empty: (page) => page.goto('/#/review'),
  'author blocked': async (page) => {
    await submitFollowUp(page);
    await toReview(page);
  },
  'with the simulations open': async (page) => {
    await openReview(page);
    await tryProblem(page);
  },
  approving: async (page) => {
    await openReview(page);
    await press(page, 'Approve');
  },
  'sending back without a reason': async (page) => {
    await openReview(page);
    await press(page, 'Send back');
    await press(page, 'Send version 1 back');
    await expect(page.getByRole('alert')).toBeVisible();
  },
  'sent back': async (page) => {
    await openReview(page);
    await sendBack(page);
  },
  'approval refused': async (page) => {
    await openReview(page);
    await moveDate(page);
    await approveVersion1(page);
    await expect(heading(page, /^Not approved/)).toBeVisible();
  },
  'reply lost': async (page) => {
    await openReview(page);
    await loseReply(page);
    await expect(heading(page, /^No reply/)).toBeVisible();
  },
  approved: async (page) => {
    await openReview(page);
    await approveVersion1(page);
  },
  'two follow-ups': async (page) => {
    await submitFollowUp(page);
    await submitSecond(page);
    await toReview(page);
  },
};
for (const [name, open] of Object.entries(VIEWS)) {
  test(`review, ${name}: fits every width and has no accessibility violations`, async ({ page }) => {
    await open(page);
    await fits(page);
  });
}
