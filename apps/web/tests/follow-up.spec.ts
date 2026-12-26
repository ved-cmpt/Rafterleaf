import type { Page } from '@playwright/test';
import { approve, approveWithoutReply, moveDate, openOrder, press, REASON, sendBack, tabAndPress } from './steps';
import { expect, fits, openReview, submitFollowUp, test } from './fixtures';

const card = (page: Page) => page.getByRole('region', { name: 'Follow-up' });
const title = (page: Page) => card(page).getByRole('heading', { level: 2 });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const step = (page: Page) => card(page).locator('[aria-current="step"]');
const request = (page: Page) => page.getByLabel('Request to receiving');

async function confirmTag(page: Page) {
  await openOrder(page);
  await page.getByRole('radio', { name: /P-204/ }).check();
  await press(page, 'Confirm P-204');
}

test('the missing tag is asked for and never guessed', async ({ page }) => {
  await openOrder(page);
  await expect(title(page)).toHaveText('Which pump is this for?');
  await expect(card(page).getByRole('list', { name: 'Steps' }).getByRole('listitem')).toHaveText(['Confirm the tag', 'Send the request', 'Supervisor approves']);
  await expect(step(page)).toHaveText('Confirm the tag');
  await expect(button(page, 'Submit for approval')).toHaveCount(0);
  await expect(card(page)).toContainText('Needed before you can send: equipment tag.');
  await expect(card(page)).toContainText('its nameplate reads P-204');
  await expect(page.getByRole('radio')).toHaveCount(2);
  for (const radio of await page.getByRole('radio').all()) await expect(radio).not.toBeChecked();
  await expect(button(page, 'Confirm tag')).toBeDisabled();

  // Each choice has its own record
  await press(page, 'Open source: P-205, Assets row 6');
  await expect(page.getByRole('region', { name: 'Source record' }).getByRole('row', { name: /P-205/ })).toBeVisible();

  await page.getByRole('radio', { name: /P-204/ }).check();
  await press(page, 'Confirm P-204');
  await expect(title(page)).toHaveText('Ask receiving to confirm the date');
  await expect(title(page)).toBeFocused();
  await expect(step(page)).toHaveText('Send the request');
  await expect(request(page)).toHaveValue('Please confirm whether PO-318 (pump seal kit) will arrive on May 21, and send the receipt once it is in.');
});

test('the tag can be changed, or kept', async ({ page }) => {
  await confirmTag(page);
  await press(page, 'Change tag');
  await expect(title(page)).toHaveText('Which pump is this for?');
  await expect(title(page)).toBeFocused();
  for (const radio of await page.getByRole('radio').all()) await expect(radio).not.toBeChecked();
  await expect(button(page, 'Submit for approval')).toHaveCount(0);
  await press(page, 'Keep P-204');
  await expect(title(page)).toBeFocused();
  await expect(card(page).locator('.request')).toContainText('P-204');
  await press(page, 'Change tag');
  await page.getByRole('radio', { name: /P-205/ }).check();
  await press(page, 'Confirm P-205');
  await expect(card(page).locator('.request')).toContainText('P-205');
  await expect(page.locator('.answer')).toContainText('Equipment tag P-205 is confirmed');
});

test('the request can be written, has a limit, and cannot be sent empty', async ({ page }) => {
  await confirmTag(page);
  await request(page).fill('  ');
  await expect(button(page, 'Submit for approval')).toBeDisabled();
  await expect(card(page)).toContainText('Needed before you can send: request.');
  await request(page).fill('x'.repeat(700));
  await expect(request(page)).toHaveValue('x'.repeat(600));
  await request(page).fill('Which carrier has PO-318?');
  await press(page, 'Submit for approval');
  await expect(title(page)).toHaveText('Waiting for Jo');
  await expect(title(page)).toBeFocused();
  await expect(step(page)).toHaveText('Supervisor approves');
  await expect(card(page)).toContainText('Which carrier has PO-318?');
  await expect(card(page)).toContainText('You cannot approve your own request.');
  await expect(request(page)).toHaveCount(0);
  await press(page, 'Continue as Jo');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Review');
});

test('an order that has its tag starts with the request', async ({ page }) => {
  await openOrder(page, 'WO-1044');
  await expect(title(page)).toHaveText('Ask receiving for a date');
  await expect(page.getByRole('radio')).toHaveCount(0);
  await press(page, 'Write the request');
  await expect(title(page)).toBeFocused();
  await expect(request(page)).toHaveValue('Please give an expected delivery date for PO-319 (valve actuator).');
  await expect(button(page, 'Change tag')).toHaveCount(0);
  await press(page, 'Submit for approval');
  await expect(title(page)).toHaveText('Waiting for Jo');
});

test('a version that was sent back shows the reason and leads to version 2', async ({ page }) => {
  await openReview(page);
  await sendBack(page);
  await openOrder(page);
  await expect(title(page)).toHaveText('Jo sent version 1 back');
  await expect(card(page)).toContainText(`Reason: ${REASON}`);
  await expect(button(page, 'Prepare version 2')).toHaveCount(0);
  await expect(card(page)).toContainText('You are acting as Jo, the supervisor. Only Alex can write the request.');
  await press(page, 'Continue as Alex');
  await expect(title(page)).toBeFocused();
  await press(page, 'Prepare version 2');
  await expect(title(page)).toBeFocused();

  const changes = card(page).locator('.changes');
  await expect(changes).toContainText('Changes since version 1');
  await expect(changes).toContainText('Nothing changed yet.');
  await request(page).fill('Confirm the May 21 delivery of PO-318 and name the carrier.');
  await expect(changes.locator('del')).toContainText('Please confirm whether PO-318');
  await expect(changes.locator('ins')).toContainText('name the carrier');
  await press(page, 'Submit for approval');
  await expect(card(page).locator('.request')).toContainText('Version2');
  await press(page, 'Continue as Jo');
  await approve(page, 2);
  await openOrder(page);
  await expect(title(page)).toHaveText('Follow-up FU-1042 is approved');
});

test('a version that is out of date shows what changed and is written again', async ({ page }) => {
  await openReview(page);
  await moveDate(page);
  await approve(page);
  await openOrder(page);
  await expect(title(page)).toHaveText('Version 1 is out of date');
  await expect(card(page).getByRole('row', { name: 'Expected May 21 May 26' })).toBeVisible();
  await press(page, 'Continue as Alex');
  await press(page, 'Prepare version 2');
  await expect(request(page)).toHaveValue(/May 26/);
  await expect(card(page).getByRole('row', { name: 'Expected May 21 May 26' })).toBeVisible();
  await expect(card(page)).toContainText('Check that the request matches the new date before you send it.');
  await expect(card(page).locator('.changes')).toContainText('Delivery expected nine days late');
  await press(page, 'Submit for approval');
  await expect(title(page)).toHaveText('Waiting for Jo');
});

test('an approval without a reply is not called saved', async ({ page }) => {
  await openReview(page);
  await approveWithoutReply(page);
  await openOrder(page);
  await expect(title(page)).toHaveText('Version 1 is approved, but the save is not confirmed');
  await expect(card(page)).toContainText('Jo has to retry the save on the review page.');
  await expect(card(page)).not.toContainText('FU-1042');
  await press(page, 'Go to review');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Review');
});

test('an approved follow-up says that nobody was contacted', async ({ page }) => {
  await openReview(page);
  await approve(page);
  await openOrder(page);
  await expect(title(page)).toHaveText('Follow-up FU-1042 is approved');
  await expect(card(page)).toContainText('Nobody was contacted and no work was authorized.');
  await expect(card(page).getByRole('listitem').filter({ hasText: 'done' })).toHaveCount(3);
  await card(page).getByRole('link', { name: 'See the history' }).click();
  await expect(page).toHaveURL(/#\/history$/);
});

test('a person who may not write can switch, on an order with nothing started', async ({ page }) => {
  await submitFollowUp(page);
  await press(page, 'Continue as Jo');
  await openOrder(page, 'WO-1044');
  await expect(button(page, 'Write the request')).toHaveCount(0);
  await press(page, 'Continue as Alex');
  await expect(title(page)).toBeFocused();
  await expect(button(page, 'Write the request')).toBeVisible();
});

const STATES: Record<string, (page: Page) => Promise<unknown>> = {
  'a chosen tag': async (page) => {
    await openOrder(page);
    await page.getByRole('radio', { name: /P-204/ }).check();
  },
  'a draft': confirmTag,
  'a request that waits': submitFollowUp,
  'a version sent back': async (page) => {
    await openReview(page);
    await sendBack(page);
    await openOrder(page);
  },
  'version 2 with its changes': async (page) => {
    await openReview(page);
    await moveDate(page);
    await approve(page);
    await openOrder(page);
    await press(page, 'Continue as Alex');
    await press(page, 'Prepare version 2');
  },
  'an unconfirmed save': async (page) => {
    await openReview(page);
    await approveWithoutReply(page);
    await openOrder(page);
  },
  'an approved follow-up': async (page) => {
    await openReview(page);
    await approve(page);
    await openOrder(page);
  },
};

for (const [name, show] of Object.entries(STATES)) {
  test(`${name}: fits every width and has no accessibility violations`, async ({ page }) => {
    await show(page);
    await expect(card(page)).toBeVisible();
    await fits(page);
  });
}

test('the request can be prepared with the keyboard alone', async ({ page }) => {
  await openOrder(page);
  await tabAndPress(page, button(page, 'Open source: PO-318, Deliveries row 8'));
  await tabAndPress(page, button(page, 'Back to the answer'));
  await expect(button(page, 'Open source: PO-318, Deliveries row 8')).toBeFocused();
  await tabAndPress(page, page.getByRole('radio', { name: /P-204/ }), 'Space');
  await tabAndPress(page, button(page, 'Confirm P-204'));
  await expect(title(page)).toBeFocused();
  await tabAndPress(page, button(page, 'Submit for approval'));
  await expect(title(page)).toBeFocused();
  await tabAndPress(page, button(page, 'Continue as Jo'));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Review');
});

test('WO-1042 at 390 px, from the answer to the review', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await confirmTag(page);
  await expect(title(page)).toBeInViewport();
  await press(page, 'Submit for approval');
  await expect(title(page)).toBeInViewport();
  await press(page, 'Continue as Jo');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Review');
});
