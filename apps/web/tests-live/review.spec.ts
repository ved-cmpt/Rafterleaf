import type { Page } from '@playwright/test';
import { expect, fitsAndIsAccessible, heading, press, savedToken, test } from './fixtures';
import { checks, menuLink, reviewAsJo, startWorkspace, submitLive } from './review-flow';

const reason = (page: Page) => page.getByLabel('What should Alex change?');
const actAs = async (page: Page, name: RegExp) => {
  await page.getByRole('button', { name: /Switch person/ }).filter({ visible: true }).click();
  await page.getByRole('group', { name: 'Profile menu' }).getByRole('button', { name }).click();
};

test('from submitted to approved, with one return', async ({ page, api }) => {
  await startWorkspace(page);
  await submitLive(page);

  // The author cannot decide, and neither can the auditor
  await menuLink(page, /^Review/).click();
  await expect(page.getByText('Alex wrote this follow-up, so Alex cannot decide on it.')).toBeVisible();
  await actAs(page, /^Sam/);
  await expect(page.getByText('Sam is the auditor and can read this, but not decide on it.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  await expect(page.getByText('Try a problem')).toHaveCount(0);

  await press(page, 'Continue as Jo');
  await expect(checks(page)).toHaveCount(3);
  await expect(checks(page).nth(1)).toContainText('Equipment tag was confirmed by Alex');
  await expect(page.locator('.review-checks .failed')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Source record' }).locator('.cited')).toContainText('Pump seal kit');

  // Jo returns it
  await press(page, 'Send back');
  await expect(heading(page, 'Send version 1 back')).toBeFocused();
  await press(page, 'Send version 1 back');
  await expect(page.getByRole('alert')).toContainText('Give a reason');
  await reason(page).fill('Ask which carrier has the kit.');
  await press(page, 'Send version 1 back');
  await expect(heading(page, 'Sent back: WO-1042, version 1')).toBeFocused();
  await expect(page.getByText('Ask which carrier has the kit.')).toBeVisible();

  // Alex prepares version 2
  await press(page, 'Continue as Alex and revise');
  await expect(page).toHaveURL(/#\/live\/orders\/WO-1042$/);
  const token = await savedToken(page);
  const headers = { Authorization: `Bearer ${token}` };
  const url = `${api}/api/v1/follow-ups/WO-1042`;
  const editOf = async (reply: { json: () => Promise<unknown> }) => ((await reply.json()) as { edit: number }).edit;
  let edit = await editOf(await page.request.get(url, { headers }));
  edit = await editOf(await page.request.post(`${url}/revise`, { headers, data: { expectedEdit: edit } }));
  edit = await editOf(await page.request.patch(url, { headers, data: { expectedEdit: edit, request: 'Confirm the May 21 delivery of PO-318 and name the carrier.' } }));
  await page.request.post(`${url}/submit`, { headers, data: { expectedEdit: edit } });
  await menuLink(page, /^Review/).click();
  await press(page, 'Continue as Jo');
  await expect(heading(page, 'Changes since version 1')).toBeVisible();
  await press(page, 'Approve');
  await expect(heading(page, 'Approve version 2?')).toBeFocused();
  await expect(page.getByText('It does not contact a supplier or authorize any work.')).toBeVisible();
  await press(page, 'Approve version 2');
  await expect(heading(page, 'Approved: WO-1042, version 2')).toBeFocused();
  await expect(page.getByText('Follow-up FU-1042 is recorded in your workspace. Nobody was contacted and no work was authorized.')).toBeVisible();
  await expect(page.getByText('Delivery status: not_connected.')).toContainText('only used in tests');
  await page.getByRole('link', { name: 'See the history' }).click();
  await expect(page.getByRole('main').getByRole('listitem').filter({ hasText: 'Jo approved version 2' })).toHaveCount(1);
  expect(await (await page.request.get(url, { headers })).json()).toMatchObject({ state: 'approved', recordId: 'FU-1042', delivery: { status: 'not_connected' } });
});

test('a source record that changes during review blocks the approval', async ({ page, api }) => {
  const move = (expected: string) => page.request.post(`${api}/test/expected-date`, { data: { po_number: 'PO-317', expected } });
  // WO-1046 is on time, so it is made late first. No other test uses it.
  await move('2027-05-22');
  await startWorkspace(page);
  await submitLive(page, 'WO-1046');
  await menuLink(page, /^Review/).click();
  await press(page, 'Continue as Jo');
  await expect(checks(page).nth(1)).toContainText('Equipment tag matches the work order');
  await press(page, 'Approve');
  await move('2027-05-26');
  await press(page, 'Approve version 1');
  await expect(page.getByRole('alert')).toContainText('A source record changed after this was submitted.');
  await expect(page.getByRole('row', { name: 'Delivery expected May 22 May 26' })).toBeVisible();
  await expect(checks(page).nth(2)).toContainText('Failed: Source records changed after version 1');
  await expect(page.getByText('FU-1046')).toHaveCount(0);
  await move('2027-05-20');
});

test('approving from another tab first is handled without a second record', async ({ page, api }) => {
  await startWorkspace(page);
  await reviewAsJo(page);
  await press(page, 'Approve');
  const first = await page.request.post(`${api}/api/v1/follow-ups/WO-1042/decision`, {
    headers: { Authorization: `Bearer ${await savedToken(page)}` },
    data: { version: 1, outcome: 'approved' },
  });
  expect(first.status()).toBe(200);
  await press(page, 'Approve version 1');
  await expect(heading(page, 'Approved: WO-1042, version 1')).toBeVisible();
  await page.getByRole('link', { name: 'See the history' }).click();
  await expect(page.getByRole('main').getByRole('listitem').filter({ hasText: 'approved version 1' })).toHaveCount(1);
});

test('losing the network while sending back keeps the reason', async ({ page, context }) => {
  await startWorkspace(page);
  await reviewAsJo(page);
  await press(page, 'Send back');
  await reason(page).fill('Name the carrier.');
  await context.setOffline(true);
  await press(page, 'Send version 1 back');
  await expect(page.getByRole('alert')).toContainText('This device is offline.');
  await expect(page.getByRole('alert')).toContainText('Anything you typed is kept.');
  await expect(reason(page)).toHaveValue('Name the carrier.');
  await context.setOffline(false);
  await press(page, 'Send version 1 back');
  await expect(heading(page, 'Sent back: WO-1042, version 1')).toBeVisible();
});

test('a typed reason survives when the decision is made elsewhere', async ({ page, api }) => {
  await startWorkspace(page);
  await reviewAsJo(page);
  await press(page, 'Send back');
  await reason(page).fill('Name the carrier.');
  await page.request.post(`${api}/api/v1/follow-ups/WO-1042/decision`, {
    headers: { Authorization: `Bearer ${await savedToken(page)}` },
    data: { version: 1, outcome: 'approved' },
  });
  await press(page, 'Send version 1 back');
  await expect(heading(page, 'Approved: WO-1042, version 1')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Text that was not saved' }).getByRole('textbox')).toHaveValue('Name the carrier.');
});

test('a lost reply shows what the server really saved', async ({ page }) => {
  await startWorkspace(page);
  await reviewAsJo(page);
  await press(page, 'Approve');
  await page.route('**/decision', async (route) => {
    // Real: the server saves the approval, then the reply is dropped.
    await route.fetch();
    await route.abort('connectionreset');
  });
  await press(page, 'Approve version 1');
  await expect(heading(page, 'Approved: WO-1042, version 1')).toBeVisible();
  await expect(page.getByText('FU-1042')).toHaveCount(1);
});

test('an empty review leads to a work order', async ({ page }) => {
  await startWorkspace(page);
  await menuLink(page, /^Review/).click();
  await expect(heading(page, 'Nothing is waiting for a decision')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open WO-1042' })).toHaveAttribute('href', '#/live/orders/WO-1042');
});

const VIEWS: Record<string, (page: Page) => Promise<unknown>> = {
  'sending back': async (page) => press(page, 'Send back'),
  approved: async (page) => {
    await press(page, 'Approve');
    await press(page, 'Approve version 1');
    await expect(heading(page, /^Approved/)).toBeVisible();
  },
};
for (const [name, open] of Object.entries(VIEWS)) {
  test(`live review, ${name}: fits every width and has no accessibility violations`, async ({ page }) => {
    await startWorkspace(page);
    await reviewAsJo(page);
    await open(page);
    await fitsAndIsAccessible(page);
  });
}
