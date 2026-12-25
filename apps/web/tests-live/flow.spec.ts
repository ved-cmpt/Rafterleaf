import { draftWithTag, expect, heading, press, savedToken, startLive, strip, submitAndReview, test } from './fixtures';

test('from starting a workspace to an approved follow-up, with one return', async ({ page, api }) => {
  await startLive(page);
  await expect(page.locator('.orders tbody tr')).toHaveCount(10);

  // The answer and its evidence come from the API
  await page.getByRole('link', { name: 'WO-1042', exact: true }).click();
  await expect(page.getByText('PO-318 shows May 21 as the expected delivery date, four days after the May 17 requirement. No receipt is recorded.')).toBeVisible();
  await expect(page.getByText('Status: Needs your input')).toBeVisible();
  const evidence = page.getByRole('region', { name: 'Evidence', exact: true });
  await expect(evidence.getByRole('row', { name: /8 \(cited row\) PO-318 Pump seal kit May 17 May 21 blank/ })).toBeVisible();
  await press(page, 'Open source: RC-07 revision 3, page 2, clause 4');
  await expect(evidence.locator('mark')).toHaveText('A delivery follow-up must include the purchase order number and equipment tag.');
  await expect(evidence).toContainText('Revision 2 was not used. Revision 3 replaced it on 2027-05-01.');

  // The tag is asked for, never filled in
  await press(page, 'Draft a follow-up');
  await expect(heading(page, 'Follow-up draft, version 1')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Submit version 1 for review' })).toBeDisabled();
  await expect(page.getByText('To submit, add: equipment tag.')).toBeVisible();
  await page.getByRole('radio', { name: /P-204/ }).check();
  await press(page, 'Confirm P-204');
  await press(page, 'Submit version 1 for review');
  await expect(heading(page, 'Version 1 is waiting for Jo')).toBeFocused();

  // The author cannot decide, and neither can the auditor
  await page.getByRole('link', { name: 'Review', exact: true }).click();
  await expect(page.getByText('Alex wrote this follow-up, so Alex cannot decide on it.')).toBeVisible();
  await page.getByRole('radio', { name: 'Sam, auditor' }).check();
  await expect(page.getByText('Sam is the auditor and can read this, but not decide on it.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);

  // Jo returns it
  await press(page, 'Switch to Jo');
  await press(page, 'Return with a reason');
  await press(page, 'Return version 1');
  await expect(page.getByRole('alert')).toContainText('Give a reason');
  await page.getByLabel('What should Alex change?').fill('Ask which carrier has the kit.');
  await press(page, 'Return version 1');
  await expect(heading(page, 'Returned: WO-1042, version 1')).toBeFocused();

  // Alex prepares version 2
  await page.getByRole('link', { name: 'Open WO-1042' }).click();
  await press(page, 'Switch to Alex');
  await press(page, 'Prepare version 2');
  await page.getByLabel('Request to receiving').fill('Confirm the May 21 delivery of PO-318 and name the carrier.');
  await press(page, 'Submit version 2 for review');
  await press(page, 'Switch to Jo and review');
  await expect(heading(page, 'Changes since version 1')).toBeVisible();
  await press(page, 'Approve');
  await press(page, 'Approve version 2');
  await expect(heading(page, 'Approved: WO-1042, version 2')).toBeFocused();
  await expect(page.getByText('Follow-up FU-1042 is recorded in your workspace.')).toBeVisible();
  await expect(page.getByText('Delivery status: not_connected.')).toContainText('only used in tests');

  // The history is in the database
  await page.getByRole('link', { name: 'See the history' }).click();
  const events = page.getByRole('main').getByRole('listitem');
  await expect(events.filter({ hasText: 'Jo returned version 1' })).toContainText('Ask which carrier has the kit.');
  await expect(events.filter({ hasText: 'Jo approved version 2' })).toHaveCount(1);
  const token = await savedToken(page);
  const reply = await page.request.get(`${api}/api/v1/follow-ups/WO-1042`, { headers: { Authorization: `Bearer ${token}` } });
  expect(await reply.json()).toMatchObject({ state: 'approved', recordId: 'FU-1042', delivery: { status: 'not_connected' } });

  // Leaving ends the session on the server too
  await press(page, 'Leave live server');
  await expect(page.getByText('Guided demo · Sample responses')).toBeVisible();
  await expect(heading(page, 'Cedar Yard work orders')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use the live server' })).toBeVisible();
  await expect.poll(async () => (await page.request.get(`${api}/api/v1/session`, { headers: { Authorization: `Bearer ${token}` } })).status()).toBe(401);
  expect(await page.evaluate(() => [sessionStorage.length, localStorage.length, document.cookie])).toEqual([0, 0, '']);
});

test('the report and the order search come from the API', async ({ page }) => {
  await startLive(page);
  await page.getByRole('link', { name: 'Report', exact: true }).click();
  await expect(page.getByText('May 17 to May 23, 2027')).toBeVisible();
  const groups = { Received: ['WO-1043'], 'Forecast late': ['WO-1042'], 'No expected date': ['WO-1044'], 'Needs document review': ['WO-1045', 'WO-1048'] };
  for (const [group, orders] of Object.entries(groups)) {
    const row = page.locator('.report-live tbody tr').filter({ hasText: group }).first();
    await expect(row.locator('.number')).toHaveText(String(orders.length));
    await expect(row.getByRole('link')).toHaveText(orders);
  }

  await page.getByRole('link', { name: 'Work orders', exact: true }).click();
  await page.getByRole('searchbox').fill('po-318');
  await expect(page.locator('.orders tbody tr')).toHaveCount(1);
  await page.getByRole('searchbox').fill('zzz');
  await press(page, 'Clear search and status');
  await expect(page.locator('.orders tbody tr')).toHaveCount(10);
  await page.getByLabel('Status').selectOption('Needs document review');
  await expect(page.locator('.orders tbody tr')).toHaveCount(2);
});

test('a conflict and an unknown order are shown as the API reports them', async ({ page }) => {
  await startLive(page);
  await page.goto('/#/live/orders/WO-1048');
  await expect(page.getByText('Status: Conflict')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Evidence', exact: true })).toContainText('Revision 2 is also in effect.');
  await page.goto('/#/live/orders/WO-2001');
  await expect(page.getByRole('alert')).toContainText('There is no such record in this project.');
});

test('a source record that changes during review blocks the approval', async ({ page, api }) => {
  const move = (expected: string) => page.request.post(`${api}/test/expected-date`, { data: { po_number: 'PO-317', expected } });
  // WO-1046 is on time, so it is made late first. No other test uses it.
  await move('2027-05-22');
  await startLive(page);
  await page.getByRole('link', { name: 'WO-1046', exact: true }).click();
  await press(page, 'Draft a follow-up');
  await press(page, 'Submit version 1 for review');
  await press(page, 'Switch to Jo and review');
  await press(page, 'Approve');
  await move('2027-05-26');
  await press(page, 'Approve version 1');
  await expect(page.getByRole('alert')).toContainText('A source record changed after this was submitted.');
  await expect(page.getByRole('row', { name: 'Delivery expected May 22 May 26' })).toBeVisible();
  await expect(page.getByText('FU-1046')).toHaveCount(0);
  await move('2027-05-20');
});

test('two visitors have separate workspaces, and a reload keeps your own', async ({ page, browser, baseURL }) => {
  await startLive(page);
  await draftWithTag(page);
  await page.reload();
  await expect(strip(page)).toContainText('Live server');
  await expect(page.getByRole('button', { name: 'Submit version 1 for review' })).toBeEnabled();

  const other = await browser.newPage({ baseURL });
  await startLive(other);
  await expect(other.getByRole('row', { name: /WO-1042/ })).not.toContainText('Follow-up');
  await other.close();
});

test('recorded AI runs open inside live mode, and the built-in demo leads back', async ({ page }) => {
  await startLive(page);
  await page.getByRole('link', { name: 'AI runs' }).click();
  await page.getByRole('link', { name: 'What must a delivery follow-up include?' }).click();
  await expect(strip(page)).toContainText('Live server');
  await page.getByRole('link', { name: 'guided case in the built-in demo' }).click();
  await expect(page.getByText('Guided demo · Sample responses')).toBeVisible();
  await page.getByRole('link', { name: 'Open your live workspace' }).click();
  await expect(strip(page)).toContainText('Live server');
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
  await tabTo('button', 'Use the live server');
  await expect(heading(page, 'Cedar Yard work orders')).toBeFocused();
  await tabTo('link', 'WO-1042');
  await tabTo('button', 'Draft a follow-up');
  await expect(heading(page, 'Follow-up draft, version 1')).toBeFocused();
  await tabTo('radio', /P-204/, 'Space');
  await tabTo('button', 'Confirm P-204');
  await expect(page.getByRole('button', { name: 'Submit version 1 for review' })).toBeEnabled();
  await tabTo('button', 'Submit version 1 for review');
  await expect(heading(page, 'Version 1 is waiting for Jo')).toBeFocused();
  await tabTo('button', 'Switch to Jo and review');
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
