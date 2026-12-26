import type { Page, Route } from '@playwright/test';
import { approve, clickOn, press, REASON, sendBack, tabAndPress } from '../tests/steps';
import { expect, fitsAndIsAccessible, savedToken, test } from './fixtures';

const TYPED = 'Please name the carrier for PO-318 and give the arrival time.';
const NOT_SAVED = 'Your text is not saved on the server yet.';
const FOLLOW_UP = '**/api/v1/follow-ups/WO-1042';
const FOLLOW_UPS = '**/api/v1/follow-ups';

const level1 = (page: Page) => page.getByRole('heading', { level: 1 });
const rows = (page: Page) => page.getByRole('table', { name: 'Work orders' }).locator('tbody').getByRole('row');
const card = (page: Page) => page.getByRole('region', { name: 'Follow-up' });
const title = (page: Page) => card(page).getByRole('heading', { level: 2 });
const answer = (page: Page) => page.locator('.answer');
const source = (page: Page) => page.getByRole('region', { name: 'Source record' });
const request = (page: Page) => page.getByLabel('Request to receiving');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const kept = (page: Page) => page.getByRole('region', { name: 'Text that was not saved' });
const open = (page: Page, path: string) => page.goto(`/#/live/${path}`);

async function start(page: Page, path = 'orders') {
  await page.goto('/#/live');
  await press(page, 'Start a live workspace');
  await expect(page).toHaveURL(/#\/live\/overview$/);
  await open(page, path);
  await expect(level1(page)).not.toHaveText('Overview');
}

async function draft(page: Page) {
  await start(page, 'orders/WO-1042');
  await page.getByRole('radio', { name: /P-204/ }).check();
  await press(page, 'Confirm P-204');
  await expect(button(page, 'Submit for approval')).toBeEnabled();
}

async function typed(page: Page) {
  await draft(page);
  await request(page).fill(TYPED);
  await expect(page.getByText(NOT_SAVED)).toBeVisible();
}

async function submitted(page: Page) {
  await draft(page);
  await press(page, 'Submit for approval');
  await expect(title(page)).toHaveText('Waiting for Jo');
}

async function onReview(page: Page) {
  await submitted(page);
  await press(page, 'Continue as Jo');
  await expect(level1(page)).toHaveText('Review');
}

const headers = async (page: Page) => ({ Authorization: `Bearer ${await savedToken(page)}` });
const endWorkspace = async (page: Page, api: string) => page.request.delete(`${api}/api/v1/session`, { headers: await headers(page) });
const saved = async (page: Page, api: string) =>
  (await page.request.get(`${api}/api/v1/follow-ups/WO-1042`, { headers: await headers(page) })).json() as Promise<{ edit: number; equipmentTag: string; request: string }>;

/** Answers matching calls of one method with an error in the API's own shape. */
const refuse = (page: Page, url: string, method: string, status: number, code: string, wait: number) =>
  page.route(url, (route: Route) =>
    route.request().method() === method
      ? route.fulfill({
          status,
          headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Retry-After', 'Retry-After': String(wait) },
          json: { code, message: 'Server wording', traceId: 'test', fields: [] },
        })
      : route.continue(),
  );

test('the list, the search and the status choice are answered by the API', async ({ page }) => {
  await start(page);
  await expect(rows(page)).toHaveCount(10);
  await expect(rows(page).filter({ hasText: 'WO-1042' })).toContainText('4 days late');
  await expect(rows(page).filter({ hasText: 'WO-1042' })).toContainText('Missing');
  const tab = (name: string) => page.getByRole('group', { name: 'Show' }).getByRole('button', { name, exact: true });
  for (const [name, n] of Object.entries({ 'Needs attention': 4, 'Waiting on materials': 2, 'Delivery received': 5, 'No equipment tag': 1, All: 10 })) {
    await tab(`${name} ${n}`).click();
    await expect(rows(page), name).toHaveCount(n);
  }

  const asked = page.waitForRequest((r) => r.url().includes('/api/v1/orders?q=po-318'));
  await page.getByRole('searchbox').fill('po-318');
  await asked;
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole('searchbox').fill('zzz');
  await press(page, 'Show all work orders');
  await expect(rows(page)).toHaveCount(10);
  const chosen = page.waitForRequest((r) => r.url().includes('status=needs_review'));
  await page.getByLabel('Status').selectOption('Needs review');
  await chosen;
  await expect(rows(page)).toHaveCount(2);

  await clickOn(page, rows(page).filter({ hasText: 'WO-1045' }).getByText('N-120'));
  await expect(level1(page)).toHaveText('Replace panel nameplates');
});

test('the answer and its records come from the API', async ({ page }) => {
  await start(page, 'orders/WO-1042');
  await expect(level1(page)).toHaveText('Replace pump seal');
  await expect(answer(page)).toContainText('Status: Needs input');
  await expect(answer(page)).toContainText('Expected May 21, needed May 17');
  await expect(page.getByRole('img', { name: 'Needed May 17. Today May 18. Work planned May 19. Expected May 21. Four days late.' })).toBeVisible();
  await expect(source(page).getByRole('row', { name: /8 \(cited row\) 318 Pump seal kit May 17 May 21 blank/ })).toBeVisible();
  await press(page, 'Open source: RC-07 rev 3, page 2, clause 4');
  await expect(source(page).locator('mark')).toHaveText('A delivery follow-up must include the purchase order number and equipment tag.');
  await expect(source(page)).toContainText('Revision 2 is not used');
  await expect(page.getByRole('link', { name: 'See the AI answer' })).toHaveAttribute('href', '#/live/runs/delivery-1042');
});

test('after the tag is confirmed, the status, the headline, the rows and the facts agree', async ({ page }) => {
  await start(page, 'orders/WO-1042');
  const equipment = page.locator('.order-facts > div').filter({ hasText: 'Equipment' }).locator('dd');
  await expect(equipment).toHaveText('Missing');
  await expect(answer(page).getByRole('heading')).toContainText('the equipment tag is missing');
  for (const radio of await page.getByRole('radio').all()) await expect(radio).not.toBeChecked();
  await expect(button(page, 'Confirm tag')).toBeDisabled();
  await page.getByRole('radio', { name: /P-204/ }).check();
  await press(page, 'Confirm P-204');

  await expect(title(page)).toHaveText('Ask receiving to confirm the date');
  await expect(title(page)).toBeFocused();
  await expect(answer(page)).toContainText('Status: Answered');
  await expect(answer(page).getByRole('heading')).toHaveText('The pump seal kit is expected four days late. Equipment tag P-204 is confirmed.');
  await expect(answer(page)).not.toContainText(/missing|No equipment tag/i);
  await expect(equipment).toHaveText('P-204');
  await expect(page.getByRole('img', { name: /^Needed May 17\..*Four days late\.$/ })).toBeVisible();
  await open(page, 'orders');
  await expect(rows(page).filter({ hasText: 'WO-1042' })).toContainText('Follow-up: draft');
  await expect(rows(page).filter({ hasText: 'WO-1042' })).not.toContainText('Missing');
});

test('from the tag to an approved version 2, with one return', async ({ page, api }) => {
  await onReview(page);
  await sendBack(page);
  await expect.poll(async () => (await saved(page, api)) as object).toMatchObject({ state: 'returned' });
  await open(page, 'orders/WO-1042');
  await expect(title(page)).toHaveText('Jo sent version 1 back');
  await expect(card(page)).toContainText(`Reason: ${REASON}`);
  await expect(button(page, 'Prepare version 2')).toHaveCount(0);
  await press(page, 'Continue as Alex');
  await expect(button(page, 'Prepare version 2')).toBeVisible();
  await expect(title(page)).toBeFocused();
  await press(page, 'Prepare version 2');
  await expect(card(page).locator('.changes')).toContainText('Nothing changed yet.');
  await request(page).fill(TYPED);
  await expect(card(page).locator('.changes ins')).toContainText('name the carrier');
  await press(page, 'Submit for approval');
  await expect(title(page)).toHaveText('Waiting for Jo');
  await expect(card(page).locator('.request')).toContainText(TYPED);
  await press(page, 'Continue as Jo');
  await approve(page, 2);
  await expect.poll(async () => (await saved(page, api)) as object).toMatchObject({ state: 'approved' });
  await open(page, 'orders/WO-1042');
  await expect(title(page)).toHaveText('Follow-up FU-1042 is approved');
  await expect(card(page)).toContainText('Delivery status: not_connected.');
  await expect(card(page)).toContainText('Nobody was contacted and no work was authorized.');
  await expect(card(page).getByRole('link', { name: 'See the history' })).toHaveAttribute('href', '#/live/history');
});

test('the auditor can read a request, but not write or decide', async ({ page, api }) => {
  const become = async (personId: string) => {
    await page.request.put(`${api}/api/v1/session/persona`, { headers: await headers(page), data: { personId } });
    await page.evaluate((id) => {
      const live = JSON.parse(sessionStorage.getItem('rafterleaf.live') ?? '{}') as { session: { persona: unknown; personas: { id: string }[] } };
      live.session.persona = live.session.personas.find((p) => p.id === id);
      sessionStorage.setItem('rafterleaf.live', JSON.stringify(live));
    }, personId);
    await page.reload();
  };
  await submitted(page);
  await become('cy-sam');
  await expect(card(page)).toContainText('Only Jo can decide.');
  await open(page, 'orders/WO-1044');
  await expect(card(page)).toContainText('You are acting as Sam, the auditor. Only Alex can write the request.');
  await expect(button(page, 'Write the request')).toHaveCount(0);
  await press(page, 'Continue as Alex');
  await press(page, 'Write the request');
  await expect(request(page)).toHaveValue(/PO-319/);
});

test('a draft can be saved, undone and changed, and survives a reload', async ({ page, api }) => {
  await typed(page);
  await press(page, 'Undo my changes');
  await expect(request(page)).toHaveValue(/^Please confirm whether PO-318/);
  await expect(page.getByText(NOT_SAVED)).toHaveCount(0);
  await request(page).fill(TYPED);
  await press(page, 'Save draft');
  await expect(button(page, 'Save draft')).toHaveCount(0);
  await expect(request(page)).toHaveValue(TYPED);
  expect((await saved(page, api)).request).toBe(TYPED);
  await press(page, 'Change tag');
  await page.getByRole('radio', { name: /P-205/ }).check();
  await press(page, 'Confirm P-205');
  await expect(card(page).locator('.request')).toContainText('P-205');
  await page.reload();
  await expect(request(page)).toHaveValue(TYPED);
  await expect(card(page).locator('.request')).toContainText('P-205');
});

test('an expired session keeps the typed text through a new workspace', async ({ page, api }) => {
  await typed(page);
  await endWorkspace(page, api);
  await press(page, 'Save draft');
  await expect(page.getByRole('alert')).toContainText('This live workspace has ended.');
  await expect(request(page)).toHaveValue(TYPED);
  await expect(button(page, 'Submit for approval')).toBeDisabled();

  await press(page, 'Start a new live workspace');
  await expect(kept(page).getByRole('textbox')).toHaveValue(TYPED);
  await page.getByRole('radio', { name: /P-204/ }).check();
  await press(page, 'Confirm P-204');
  await expect(request(page)).toHaveValue(TYPED);
  await press(page, 'Save draft');
  await expect(button(page, 'Save draft')).toHaveCount(0);
  await expect(request(page)).toHaveValue(TYPED);
  await page.reload();
  await expect(request(page)).toHaveValue(TYPED);
});

test('an expired session can go back to the built-in demo with the typed text', async ({ page, api }) => {
  await typed(page);
  await endWorkspace(page, api);
  await press(page, 'Submit for approval');
  await press(page, 'Return to the built-in demo');
  await expect(page).toHaveURL(/#\/orders\/WO-1042$/);
  await expect(level1(page)).toHaveText('Replace pump seal');
  await expect(kept(page).getByRole('textbox')).toHaveValue(TYPED);
  await press(page, 'Discard');
  await expect(kept(page)).toHaveCount(0);
});

test('409: a change from another tab is loaded and the typed text stays', async ({ page, api }) => {
  await typed(page);
  // Real: the same workspace is edited behind this page.
  const { edit } = await saved(page, api);
  const other = await page.request.patch(`${api}/api/v1/follow-ups/WO-1042`, { headers: await headers(page), data: { expectedEdit: edit, equipmentTag: 'P-205' } });
  expect(other.status()).toBe(200);
  await press(page, 'Save draft');
  await expect(page.getByRole('alert')).toContainText('This follow-up changed since you opened it.');
  await expect(card(page).locator('.request')).toContainText('P-205');
  await expect(request(page)).toHaveValue(TYPED);
  await press(page, 'Save draft');
  await expect(button(page, 'Save draft')).toHaveCount(0);
  await expect(request(page)).toHaveValue(TYPED);
});

for (const [status, code, wait, says] of [
  [429, 'too_many_requests', 7, 'Too many requests in a short time. Try again in 7 seconds.'],
  [503, 'unavailable', 5, 'The live server cannot reach its database right now. Try again in 5 seconds.'],
] as const) {
  test(`${status} while saving says when to try again and keeps the text`, async ({ page }) => {
    await typed(page);
    await refuse(page, FOLLOW_UP, 'PATCH', status, code, wait);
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

test('no network while saving keeps the text', async ({ page, context }) => {
  await typed(page);
  await context.setOffline(true);
  await press(page, 'Save draft');
  await expect(page.getByRole('alert')).toContainText('This device is offline.');
  await expect(request(page)).toHaveValue(TYPED);
  await context.setOffline(false);
  await press(page, 'Save draft');
  await expect(button(page, 'Save draft')).toHaveCount(0);
  await expect(request(page)).toHaveValue(TYPED);
});

test('confirming the tag again after the second half failed does not start a second follow-up', async ({ page, api }) => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await start(page, 'orders/WO-1042');
  await refuse(page, FOLLOW_UP, 'PATCH', 503, 'unavailable', 5);
  // The page cannot load again before the second try, so it has to remember the start itself.
  let started = false;
  await page.route(FOLLOW_UPS, async (route) => {
    if (route.request().method() === 'POST') started = true;
    else if (started) await held;
    await route.continue();
  });
  await page.getByRole('radio', { name: /P-204/ }).check();
  await press(page, 'Confirm P-204');
  await expect(page.getByRole('alert')).toContainText('cannot reach its database');
  await page.unroute(FOLLOW_UP);
  await expect(title(page)).toHaveText('Which pump is this for?');
  const again: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST') again.push(r.url());
  });
  await page.getByRole('radio', { name: /P-204/ }).check();
  await press(page, 'Confirm P-204');
  await expect.poll(async () => (await saved(page, api)).equipmentTag).toBe('P-204');
  release();
  await expect(title(page)).toHaveText('Ask receiving to confirm the date');
  expect(again).toEqual([]);
});

test('a lost reply shows what the server really saved', async ({ page }) => {
  await draft(page);
  await page.route('**/submit', async (route) => {
    // Real: the server saves the version, then the reply is dropped.
    await route.fetch();
    await route.abort('connectionreset');
  });
  await press(page, 'Submit for approval');
  await expect(title(page)).toHaveText('Waiting for Jo');
  await expect(page.getByRole('alert')).toContainText('It may or may not have been saved.');
});

test('a slow answer says that it is waiting', async ({ page }) => {
  await draft(page);
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/submit', async (route) => {
    await held;
    await route.continue();
  });
  await press(page, 'Submit for approval');
  await expect(card(page).getByRole('status')).toHaveText('Waiting for the live server to answer.');
  await expect(button(page, 'Submit for approval')).toBeDisabled();
  release();
  await expect(title(page)).toHaveText('Waiting for Jo');
});

test('a record that changed after sending is shown on the order', async ({ page }) => {
  await submitted(page);
  // The change itself is tested against the database on the review page. Here only its report is added.
  await page.route(FOLLOW_UPS, async (route) => {
    const reply = await route.fetch();
    const body = (await reply.json()) as { items: object[] };
    const evidenceChanges = [{ field: 'delivery.expected', submitted: '2027-05-21', current: '2027-05-26' }];
    await route.fulfill({ response: reply, json: { items: body.items.map((f) => ({ ...f, evidenceChanges })) } });
  });
  await page.reload();
  await expect(card(page).getByRole('row', { name: 'Delivery expected May 21 May 26' })).toBeVisible();
  await expect(card(page)).toContainText('Jo has to send it back before a new version can be written.');
});

test('a page that failed to load can be tried again', async ({ page }) => {
  await start(page);
  await refuse(page, '**/api/v1/orders/WO-1044', 'GET', 503, 'unavailable', 5);
  await open(page, 'orders/WO-1044');
  await expect(page.getByRole('alert')).toContainText('cannot reach its database');
  await page.unroute('**/api/v1/orders/WO-1044');
  await press(page, 'Try again');
  await expect(level1(page)).toHaveText('Install valve actuator');
});

test('an unknown order is reported as the API says it', async ({ page }) => {
  await start(page, 'orders/WO-2001');
  await expect(page.getByRole('alert')).toContainText('There is no such record in this project.');
});

test('the guided questions read their records from the API', async ({ page }) => {
  await start(page, 'cases/revision-rc07');
  await expect(level1(page)).toHaveText('What must a delivery follow-up include?');
  await expect(answer(page)).toContainText('Status: Answered');
  await expect(answer(page)).toContainText('Revision 3 is in use since May 1');
  await expect(answer(page)).toContainText('Revision 2 is not used, replaced on May 1');
  await expect(page.getByRole('link', { name: 'Open WO-1042' })).toHaveAttribute('href', '#/live/orders/WO-1042');

  await page.getByRole('link', { name: 'Where should the spare seal kits for WO-1048 be stored?' }).click();
  await expect(answer(page)).toContainText('Status: Conflict');
  await expect(source(page)).toContainText('Revision 2 is also in effect');
  await expect(page.getByRole('heading', { name: 'A person needs to decide' })).toBeVisible();

  await page.getByRole('link', { name: 'When will the valve actuator for WO-1044 arrive?' }).click();
  await expect(answer(page)).toContainText('Status: Not enough evidence');
  await expect(button(page, 'Write the request')).toBeVisible();

  await open(page, 'cases/delivery-1042');
  await expect(page).toHaveURL(/#\/live\/orders\/WO-1042$/);
  await open(page, 'cases/nothing');
  await expect(level1(page)).toHaveText('Page not found');
});

test('two visitors have separate workspaces, and a reload keeps your own', async ({ page, browser, baseURL }) => {
  await draft(page);
  await page.reload();
  await expect(button(page, 'Submit for approval')).toBeEnabled();
  const other = await browser.newPage({ baseURL });
  await start(other);
  await expect(rows(other).filter({ hasText: 'WO-1042' })).toContainText('Missing');
  await expect(rows(other).filter({ hasText: 'WO-1042' })).not.toContainText('Follow-up');
  await other.close();
});

test('the request can be prepared with the keyboard alone', async ({ page }) => {
  await start(page);
  await tabAndPress(page, page.getByRole('link', { name: 'Replace pump seal WO-1042' }));
  await expect(level1(page)).toBeFocused();
  await tabAndPress(page, page.getByRole('radio', { name: /P-204/ }), 'Space');
  await tabAndPress(page, button(page, 'Confirm P-204'));
  await expect(title(page)).toHaveText('Ask receiving to confirm the date');
  await expect(title(page)).toBeFocused();
  await tabAndPress(page, button(page, 'Submit for approval'));
  await expect(title(page)).toHaveText('Waiting for Jo');
  await expect(title(page)).toBeFocused();
  await tabAndPress(page, button(page, 'Continue as Jo'));
  await expect(level1(page)).toHaveText('Review');
});

const SCREENS: Record<string, (page: Page, api: string) => Promise<unknown>> = {
  'work orders': async (page) => {
    await start(page);
    await expect(rows(page)).toHaveCount(10);
  },
  'an order without a tag': async (page) => {
    await start(page, 'orders/WO-1042');
    await expect(page.getByRole('radio', { name: /P-204/ })).toBeVisible();
  },
  'an order with a clause open': async (page) => {
    await start(page, 'orders/WO-1048');
    await expect(source(page)).toContainText('Revision 2 is also in effect');
  },
  'a draft that is not saved': typed,
  'an approved follow-up': async (page, api) => {
    await onReview(page);
    await approve(page);
    await expect.poll(async () => (await saved(page, api)) as object).toMatchObject({ state: 'approved' });
    await open(page, 'orders/WO-1042');
    await expect(title(page)).toHaveText('Follow-up FU-1042 is approved');
  },
  'the question about the procedure': async (page) => {
    await start(page, 'cases/revision-rc07');
    await expect(source(page)).toContainText('Revision 2 is not used');
  },
  'an ended workspace with typed text': async (page, api) => {
    await typed(page);
    await endWorkspace(page, api);
    await press(page, 'Save draft');
    await expect(page.getByRole('alert')).toBeVisible();
  },
};

for (const [name, show] of Object.entries(SCREENS)) {
  test(`live ${name}: fits every width and has no accessibility violations`, async ({ page, api }) => {
    await show(page, api);
    await fitsAndIsAccessible(page);
    if (process.env.SHOTS) {
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.screenshot({ path: `${process.env.SHOTS}/live-${name.replaceAll(' ', '-')}-${width}.png`, fullPage: true });
      }
    }
  });
}
