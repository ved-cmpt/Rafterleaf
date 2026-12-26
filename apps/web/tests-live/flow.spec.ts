import { actAs, draftWithTag, expect, heading, label, nav, press, savedToken, startLive, submitAndReview, test } from './fixtures';

test('from starting a workspace to an approved follow-up, with one return', async ({ page, api }) => {
  await startLive(page);
  await nav(page, 'Work orders').click();
  await expect(page.locator('tbody tr')).toHaveCount(10);

  // The answer and its evidence come from the API
  await page.getByRole('main').getByRole('link', { name: /Replace pump seal/ }).click();
  await expect(heading(page, 'The pump seal kit is expected four days late, and the equipment tag is missing.')).toBeVisible();
  await expect(page.getByText('Expected May 21, needed May 17')).toBeVisible();
  await expect(page.locator('.answer-head .chip')).toHaveText('Needs input');
  const evidence = page.getByRole('region', { name: 'Source record' });
  await expect(evidence.getByRole('row', { name: /8 \(cited row\) 318 Pump seal kit May 17 May 21 blank/ })).toBeVisible();
  await press(page, 'Open source: RC-07 rev 3, page 2, clause 4');
  await expect(evidence.locator('mark')).toHaveText('A delivery follow-up must include the purchase order number and equipment tag.');
  await expect(evidence).toContainText('Revision 2 is not used');

  // The tag is asked for, never filled in
  await expect(page.getByRole('button', { name: 'Submit for approval' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Confirm tag' })).toBeDisabled();
  await page.getByRole('radio', { name: /P-204/ }).check();
  await press(page, 'Confirm P-204');
  // Status and headline agree once the tag is confirmed.
  await expect(heading(page, 'The pump seal kit is expected four days late. Equipment tag P-204 is confirmed.')).toBeVisible();
  await expect(page.locator('.answer-head .chip')).toHaveText('Answered');
  await press(page, 'Submit for approval');
  await expect(heading(page, 'Waiting for Jo')).toBeFocused();

  // The author cannot decide, and neither can the auditor
  await nav(page, 'Review 1 waiting').click();
  await expect(page.getByText(/Alex wrote this.*cannot decide/)).toBeVisible();
  await actAs(page, 'Sam');
  await expect(page.getByText(/Sam is the auditor.*not decide/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);

  // Jo returns it
  await press(page, 'Continue as Jo');
  await press(page, 'Send back');
  await press(page, 'Send version 1 back');
  await expect(page.getByRole('alert')).toContainText('Give a reason');
  await page.getByLabel('What should Alex change?').fill('Ask which carrier has the kit.');
  await press(page, 'Send version 1 back');
  await expect(heading(page, 'Sent back: WO-1042, version 1')).toBeFocused();

  // Alex prepares version 2
  await page.getByRole('main').getByRole('link', { name: /WO-1042|Continue as Alex/ }).first().click();
  await expect(page).toHaveURL(/live\/orders\/WO-1042$/);
  await actAs(page, 'Alex');
  await press(page, 'Prepare version 2');
  await page.getByLabel('Request to receiving').fill('Confirm the May 21 delivery of PO-318 and name the carrier.');
  await press(page, 'Submit for approval');
  await press(page, 'Continue as Jo');
  await expect(heading(page, 'Changes since version 1')).toBeVisible();
  await press(page, 'Approve');
  await press(page, 'Approve version 2');
  await expect(heading(page, 'Approved: WO-1042, version 2')).toBeFocused();
  await expect(page.getByText(/FU-1042 is recorded in your workspace/)).toBeVisible();
  await expect(page.getByText('Delivery status: not_connected.')).toContainText('only used in tests');

  // The history is in the database
  await page.getByRole('link', { name: 'See the history' }).click();
  const events = page.getByRole('main').getByRole('listitem');
  await expect(events.filter({ hasText: /Jo (returned|sent back) version 1/ })).toContainText('Ask which carrier has the kit.');
  await expect(events.filter({ hasText: 'Jo approved version 2' })).toHaveCount(1);
  const token = await savedToken(page);
  const reply = await page.request.get(`${api}/api/v1/follow-ups/WO-1042`, { headers: { Authorization: `Bearer ${token}` } });
  expect(await reply.json()).toMatchObject({ state: 'approved', recordId: 'FU-1042', delivery: { status: 'not_connected' } });

  // Leaving ends the session on the server too
  await page.getByRole('button', { name: /Live server.*Leave/ }).click();
  await expect(label(page)).toContainText('Sample responses');
  await expect(page).toHaveURL(/#\/overview$/);
  await expect(page.getByRole('button', { name: /Go live/ })).toBeVisible();
  await expect.poll(async () => (await page.request.get(`${api}/api/v1/session`, { headers: { Authorization: `Bearer ${token}` } })).status()).toBe(401);
  expect(await page.evaluate(() => [sessionStorage.length, localStorage.length, document.cookie])).toEqual([0, 0, '']);
});

test('the counts and the order search come from the API', async ({ page, api }) => {
  await startLive(page);
  const headers = { Authorization: `Bearer ${await savedToken(page)}` };
  type Line = { count: number; orderIds: string[] };
  const report = (await (await page.request.get(`${api}/api/v1/reports/weekly`, { headers })).json()) as Record<'received' | 'forecastLate' | 'noExpectedDate' | 'waitingForReview', Line>;
  expect(report.forecastLate.orderIds).toEqual(['WO-1042']);
  expect(report.waitingForReview.orderIds).toEqual(['WO-1045', 'WO-1048']);
  await nav(page, 'Deliveries').click();
  await expect(page.getByText(/May 17 to (May )?23/).first()).toBeVisible();
  for (const { orderIds } of [report.received, report.forecastLate, report.noExpectedDate, report.waitingForReview]) {
    for (const id of orderIds) await expect(page.getByRole('main').getByText(id).first()).toBeVisible();
  }

  // The palette searches what the API sent.
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox').fill('po-318');
  await expect(page.getByRole('option', { name: /^WO-/ })).toHaveText(['WO-1042 Replace pump seal']);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/live\/orders\/WO-1042$/);
});

test('a conflict and an unknown order are shown as the API reports them', async ({ page }) => {
  await startLive(page);
  await page.goto('/#/live/orders/WO-1048');
  await expect(page.locator('.answer-head .chip')).toHaveText('Conflict');
  await expect(page.getByRole('region', { name: 'Source record' })).toContainText('Revision 2 is also in effect');
  await page.goto('/#/live/orders/WO-2001');
  await expect(page.getByRole('alert')).toContainText('There is no such record in this project.');
});

test('two visitors have separate workspaces, and a reload keeps your own', async ({ page, browser, baseURL }) => {
  await startLive(page);
  await draftWithTag(page);
  await page.reload();
  await expect(label(page)).toContainText('Live server');
  await expect(page.getByRole('button', { name: 'Submit for approval' })).toBeEnabled();

  const other = await browser.newPage({ baseURL });
  await startLive(other);
  await expect(nav(other, 'Review')).toHaveText('Review');
  await other.goto('/#/live/orders/WO-1042');
  await expect(other.getByRole('button', { name: 'Confirm tag' })).toBeDisabled();
  await other.close();
});

test('recorded AI runs open inside live mode, and the built-in demo leads back', async ({ page }) => {
  await startLive(page);
  await nav(page, 'AI runs').click();
  await page.getByRole('link', { name: 'What must a delivery follow-up include?' }).click();
  await expect(page).toHaveURL(/live\/runs\/revision-rc07$/);
  await expect(label(page)).toHaveText('Recorded AI runs');
  await expect(page.getByRole('button', { name: /Live server.*Leave/ })).toBeVisible();
  // The demo page is outside the workspace, which stays open.
  await page.goto('/#/cases/revision-rc07');
  await expect(label(page)).toContainText('Sample responses');
  await page.getByRole('link', { name: /Open live/ }).click();
  await expect(label(page)).toContainText('Live server');
});

test('a workspace can be worked through with the keyboard alone', async ({ page }) => {
  const tabTo = async (role: 'button' | 'link' | 'radio', name: string | RegExp, key = 'Enter') => {
    const target = page.getByRole(role, typeof name === 'string' ? { name, exact: true } : { name });
    await expect(target).toBeEnabled();
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab');
      if (await target.evaluate((el) => el === document.activeElement)) {
        expect(await target.evaluate((el) => getComputedStyle(el).outlineStyle), 'focus is visible').not.toBe('none');
        return page.keyboard.press(key);
      }
    }
    throw new Error(`Could not reach ${name} with Tab`);
  };
  await page.goto('/#/orders');
  await tabTo('button', /Go live/);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await tabTo('link', /Pump seal kit is expected 4 days late/);
  await tabTo('radio', /P-204/, 'Space');
  await tabTo('button', 'Confirm P-204');
  await expect(page.getByRole('button', { name: 'Submit for approval' })).toBeEnabled();
  await tabTo('button', 'Submit for approval');
  await expect(heading(page, 'Waiting for Jo')).toBeFocused();
  await tabTo('button', 'Continue as Jo');
  await tabTo('button', 'Approve');
  await tabTo('button', 'Approve version 1');
  await expect(heading(page, 'Approved: WO-1042, version 1')).toBeFocused();
});

test('approving from another tab first is handled without a second record', async ({ page, api }) => {
  await startLive(page);
  await submitAndReview(page);
  const token = await savedToken(page);
  await press(page, 'Approve');
  const first = await page.request.post(`${api}/api/v1/follow-ups/WO-1042/decision`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { version: 1, outcome: 'approved' },
  });
  expect(first.status()).toBe(200);
  await press(page, 'Approve version 1');
  await expect(heading(page, 'Approved: WO-1042, version 1')).toBeVisible();
  await page.getByRole('link', { name: 'See the history' }).click();
  await expect(page.getByRole('main').getByRole('listitem').filter({ hasText: 'approved version 1' })).toHaveCount(1);
});
