import type { Page } from '@playwright/test';
import { draftWithTag, expect, heading, label, nav, press, savedToken, startLive, submitAndReview, test } from './fixtures';

const TYPED = 'Please name the carrier for PO-318 and give the arrival time.';
const request = (page: Page) => page.getByLabel('Request to receiving');
const FOLLOW_UP = '**/api/v1/follow-ups/WO-1042';

/** Answers every matching call with an error in the API's own shape. */
const refuse = (page: Page, url: string, status: number, code: string, message: string, wait?: number) =>
  page.route(url, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.continue()
      : route.fulfill({
          status,
          headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Expose-Headers': 'Retry-After',
            ...(wait && { 'Retry-After': String(wait) }),
          },
          json: { code, message, traceId: 'test', fields: [] },
        }),
  );

async function typed(page: Page) {
  await startLive(page);
  await draftWithTag(page);
  await request(page).fill(TYPED);
  await expect(page.getByText('Your text is not saved on the server yet.')).toBeVisible();
}

test('an expired session keeps the typed text through a new workspace', async ({ page, api }) => {
  await typed(page);
  // Real: the session is ended on the server.
  await page.request.delete(`${api}/api/v1/session`, { headers: { Authorization: `Bearer ${await savedToken(page)}` } });
  await press(page, 'Save draft');
  await expect(page.getByRole('alert')).toContainText('This live workspace has ended.');
  await expect(label(page)).toContainText('this workspace has ended');
  await expect(request(page)).toHaveValue(TYPED);

  await press(page, 'Start a new live workspace');
  await expect(label(page)).toContainText('expires in 2 hours');
  await expect(page.getByRole('region', { name: 'Text that was not saved' }).getByRole('textbox')).toHaveValue(TYPED);
  await page.getByRole('radio', { name: /P-204/ }).check();
  await press(page, 'Confirm P-204');
  await expect(request(page)).toHaveValue(TYPED);
  await press(page, 'Save draft');
  await expect(page.getByText('Your text is not saved on the server yet.')).toHaveCount(0);
  await page.reload();
  await expect(request(page)).toHaveValue(TYPED);
});

test('an expired session can go back to the built-in demo with the typed text', async ({ page, api }) => {
  await typed(page);
  await page.request.delete(`${api}/api/v1/session`, { headers: { Authorization: `Bearer ${await savedToken(page)}` } });
  await press(page, 'Submit for approval');
  await press(page, 'Return to the built-in demo');
  await expect(label(page)).toContainText('Sample responses');
  await expect(heading(page, 'Replace pump seal')).toBeVisible();
  await expect(page).toHaveURL(/#\/orders\/WO-1042$/);
  await expect(page.getByRole('region', { name: 'Text that was not saved' }).getByRole('textbox')).toHaveValue(TYPED);
  await press(page, 'Discard');
  await expect(page.getByRole('region', { name: 'Text that was not saved' })).toHaveCount(0);
});

test('409: a change from another tab is loaded and the typed text stays', async ({ page, api }) => {
  await typed(page);
  // Real: the same workspace is edited behind this page.
  const headers = { Authorization: `Bearer ${await savedToken(page)}` };
  const now = (await (await page.request.get(`${api}/api/v1/follow-ups/WO-1042`, { headers })).json()) as { edit: number };
  const other = await page.request.patch(`${api}/api/v1/follow-ups/WO-1042`, { headers, data: { expectedEdit: now.edit, equipmentTag: 'P-205' } });
  expect(other.status()).toBe(200);
  await press(page, 'Save draft');
  await expect(page.getByRole('alert')).toContainText('This follow-up changed since you opened it.');
  await expect(page.locator('.request').first()).toContainText('P-205');
  await expect(request(page)).toHaveValue(TYPED);
  await press(page, 'Save draft');
  await expect(page.getByText('Your text is not saved on the server yet.')).toHaveCount(0);
});

for (const [status, code, wait, says] of [
  [429, 'too_many_requests', 7, 'Too many requests in a short time. Try again in 7 seconds.'],
  [503, 'unavailable', 5, 'The live server cannot reach its database right now. Try again in 5 seconds.'],
] as const) {
  test(`${status} while saving says when to try again and keeps the text`, async ({ page }) => {
    await typed(page);
    await refuse(page, FOLLOW_UP, status, code, 'Server wording', wait);
    await press(page, 'Save draft');
    await expect(page.getByRole('alert')).toContainText(says);
    await expect(request(page)).toHaveValue(TYPED);
    await expect(page.getByRole('link', { name: 'Return to the built-in demo' })).toBeVisible();
    await page.unroute(FOLLOW_UP);
    await press(page, 'Save draft');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(request(page)).toHaveValue(TYPED);
  });
}

test('losing the network while returning a follow-up keeps the reason', async ({ page, context }) => {
  await startLive(page);
  await submitAndReview(page);
  await press(page, 'Send back');
  await page.getByLabel('What should Alex change?').fill('Name the carrier.');
  await context.setOffline(true);
  await press(page, 'Send version 1 back');
  await expect(page.getByRole('alert')).toContainText('This device is offline.');
  await expect(page.getByLabel('What should Alex change?')).toHaveValue('Name the carrier.');
  await context.setOffline(false);
  await press(page, 'Send version 1 back');
  await expect(heading(page, 'Sent back: WO-1042, version 1')).toBeVisible();
});

test('a lost reply shows what the server really saved', async ({ page, api }) => {
  await startLive(page);
  await submitAndReview(page);
  await press(page, 'Approve');
  await page.route('**/decision', async (route) => {
    // Real: the server saves the approval, then the reply is dropped.
    await route.fetch();
    await route.abort('connectionreset');
  });
  await press(page, 'Approve version 1');
  await expect(heading(page, 'Approved: WO-1042, version 1')).toBeVisible();
  const token = await savedToken(page);
  const saved = await page.request.get(`${api}/api/v1/follow-ups/WO-1042`, { headers: { Authorization: `Bearer ${token}` } });
  expect(await saved.json()).toMatchObject({ state: 'approved', recordId: 'FU-1042' });
});

test('a server that falls asleep during work is explained, and a page can be tried again', async ({ page }) => {
  await startLive(page);
  await page.route('**/api/v1/reports/weekly', () => undefined);
  await nav(page, 'Deliveries').click();
  await expect(page.getByText('Loading from the live server.')).toBeVisible();
  await expect(page.getByText('Still waiting for the live server. It may have gone to sleep')).toBeVisible();
  await page.unroute('**/api/v1/reports/weekly');
  await nav(page, 'History').click();
  await refuse(page, '**/api/v1/reports/weekly', 503, 'unavailable', 'x', 5);
  await nav(page, 'Deliveries').click();
  await expect(page.getByRole('alert')).toContainText('cannot reach its database');
  await page.unroute('**/api/v1/reports/weekly');
  await press(page, 'Try again');
  await expect(page.getByRole('main').locator('a[href="#/live/orders/WO-1042"]').first()).toBeVisible();
});
