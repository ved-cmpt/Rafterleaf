import type { Page } from '@playwright/test';
import { approve, moveDate, openOrder, press } from './steps';
import { expect, fits, fontsReady, openReview, test } from './fixtures';

const source = (page: Page) => page.getByRole('region', { name: 'Source record' });
const answer = (page: Page) => page.locator('.answer');
const track = (page: Page) => page.getByRole('img', { name: /Today/ });
const fact = (page: Page, name: string) => page.locator('.order-facts > div').filter({ hasText: name }).locator('dd');

test('WO-1042: the answer and the records behind it', async ({ page }) => {
  await openOrder(page);
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveText('Work ordersWO-1042');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Replace pump seal');
  await expect(answer(page)).toContainText('What is holding up WO-1042? Status: Needs input');
  await expect(answer(page).getByRole('heading')).toHaveText('The pump seal kit is expected four days late, and the equipment tag is missing.');
  await expect(answer(page)).toContainText('Expected May 21, needed May 17');
  await expect(answer(page)).toContainText('Nothing received yet');
  await answer(page).getByText('What the records do not say (2)').click();
  await expect(answer(page)).toContainText('Whether May 21 is confirmed. It is a forecast on the purchase order.');
  await expect(answer(page)).toContainText('Whether work on site is delayed.');

  await press(page, 'Open source: PO-318, Deliveries row 8');
  await expect(source(page).getByRole('row', { name: /8 \(cited row\) 318 Pump seal kit May 17 May 21 blank/ })).toBeVisible();
  const clause = page.getByRole('button', { name: 'Open source: RC-07 rev 3, page 2, clause 4' });
  await clause.click();
  await expect(source(page).getByRole('heading')).toBeFocused();
  await expect(source(page)).toContainText('RC-07 revision 3, page 2, clause 4');
  await expect(source(page).locator('mark')).toHaveText('A delivery follow-up must include the purchase order number and equipment tag.');
  await expect(source(page)).toContainText('Revision 2 is not used');
  await page.keyboard.press('Escape');
  await expect(clause).toBeFocused();
});

test('the headline, the status, the rows and the facts agree before and after the tag is confirmed', async ({ page }) => {
  await openOrder(page);
  await expect(fact(page, 'Equipment')).toHaveText('Missing');
  await expect(answer(page)).toContainText('Status: Needs input');
  await expect(answer(page)).toContainText('No equipment tag on the order');
  const dates = await track(page).getAttribute('aria-label');

  await page.getByRole('radio', { name: /P-204/ }).check();
  await press(page, 'Confirm P-204');
  await expect(answer(page)).toContainText('Status: Answered');
  await expect(answer(page).getByRole('heading')).toHaveText('The pump seal kit is expected four days late. Equipment tag P-204 is confirmed.');
  await expect(answer(page)).toContainText('Equipment tag P-204 is confirmed');
  await expect(answer(page)).not.toContainText(/missing|No equipment tag/i);
  await expect(fact(page, 'Equipment')).toHaveText('P-204');
  await expect(track(page)).toHaveAttribute('aria-label', dates ?? '');
  expect(dates).toBe('Needed May 17. Today May 18. Work planned May 19. Expected May 21. Four days late.');
});

test('the answer, the date track and the source follow the simulated change', async ({ page }) => {
  await openReview(page);
  await moveDate(page);
  await approve(page);
  await openOrder(page);
  await expect(answer(page).getByRole('heading')).toContainText('nine days late');
  await expect(track(page)).toHaveAccessibleName(/Expected May 26\. Nine days late\./);
  await expect(source(page).getByRole('row', { name: /318 Pump seal kit May 17 May 26/ })).toBeVisible();
});

const TRACKS: Record<string, string | null> = {
  'WO-1039': 'Needed and received May 10. Work planned May 12. Today May 18.',
  'WO-1040': 'Received May 13. Needed May 14. Work planned May 17. Today May 18. One day early.',
  'WO-1042': 'Needed May 17. Today May 18. Work planned May 19. Expected May 21. Four days late.',
  'WO-1044': 'Today May 18. Needed May 19. Work planned May 21. No expected date.',
  'WO-1045': null,
  'WO-1046': 'Today May 18. Needed and expected May 20. Work planned May 21.',
  'WO-1047': 'Needed May 12. Received May 14. Today and work planned May 18. Two days late.',
  'WO-1048': null,
};

/** Labels that touch each other, or leave their card. */
const crowded = (page: Page) =>
  page.locator('.order-track').evaluate((el) => {
    const card = (el.closest('.card') ?? el).getBoundingClientRect();
    const labels = [...el.querySelectorAll('span')].map((s) => ({ text: s.textContent, box: s.getBoundingClientRect() }));
    const outside = labels.filter(({ box }) => box.left < card.left || box.right > card.right).map((l) => `${l.text} outside`);
    const touching = labels.flatMap((a, i) =>
      labels.slice(i + 1)
        .filter((b) => a.box.left < b.box.right && b.box.left < a.box.right && a.box.top < b.box.bottom && b.box.top < a.box.bottom)
        .map((b) => `${a.text} touches ${b.text}`));
    return [...outside, ...touching];
  });

test('the date track describes every delivery, and its labels never collide', async ({ page }) => {
  for (const [id, text] of Object.entries(TRACKS)) {
    await openOrder(page, id);
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText(id);
    if (!text) {
      await expect(page.locator('.order-track')).toHaveCount(0);
      continue;
    }
    await expect(track(page)).toHaveAccessibleName(text);
    await fontsReady(page);
    for (const width of [360, 390, 480, 768, 961, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await crowded(page), `${id} at ${width}px`).toEqual([]);
    }
  }
});

test('the labels do not collide after the simulated change', async ({ page }) => {
  await openReview(page);
  await moveDate(page);
  await openOrder(page);
  await expect(track(page)).toHaveAccessibleName(/May 26/);
  await fontsReady(page);
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await crowded(page), `${width}px`).toEqual([]);
  }
});

for (const id of ['WO-1042', 'WO-1044', 'WO-1045', 'WO-1046', 'WO-1047', 'WO-1048']) {
  test(`order ${id}: fits every width and has no accessibility violations`, async ({ page }) => {
    await openOrder(page, id);
    await fits(page);
  });
}

test('an order with its clause and limits open fits every width', async ({ page }) => {
  await openOrder(page);
  await answer(page).getByText('What the records do not say (2)').click();
  await press(page, 'Open source: RC-07 rev 3, page 2, clause 4');
  await fits(page);
});

test('WO-1048 leaves the choice to a person, and has no follow-up', async ({ page }) => {
  await openOrder(page, 'WO-1048');
  await expect(answer(page)).toContainText('Status: Conflict');
  const next = page.locator('.order-next');
  await expect(next.getByRole('heading')).toHaveText('A person needs to decide');
  await expect(next.locator('button, input, a')).toHaveCount(0);
});

test('guided orders link to their recorded AI run, and the others do not', async ({ page }) => {
  await openOrder(page, 'WO-1045');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Replace panel nameplates');
  await expect(page.getByRole('link', { name: 'See the AI answer' })).toHaveCount(0);
  await openOrder(page);
  await page.getByRole('link', { name: 'See the AI answer' }).click();
  await expect(page).toHaveURL(/#\/runs\/delivery-1042$/);
});

test('a deep link survives a refresh', async ({ page }) => {
  await openOrder(page, 'WO-1044');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Install valve actuator');
  await expect(page).toHaveTitle('WO-1044 Install valve actuator · Rafterleaf');
});

test('an unknown order shows the not-found page', async ({ page }) => {
  await openOrder(page, 'WO-9999');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
  await fits(page);
});

const sheetOverflow = (page: Page) => page.locator('.sheet-scroll').evaluate((el) => el.scrollWidth - el.clientWidth);

test('on a phone the source opens as a sheet, readable without scrolling sideways', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const [id, name] of [['WO-1042', 'Open source: PO-318, Deliveries row 8'], ['WO-1044', 'Open source: PO-319, Deliveries row 9']] as const) {
    await openOrder(page, id);
    await expect(source(page)).toBeHidden();
    await press(page, name);
    await expect(source(page).getByRole('heading')).toBeFocused();
    await expect(source(page).getByRole('row', { name: /cited row/ })).toBeVisible();
    await fontsReady(page);
    expect(await sheetOverflow(page), id).toBeLessThanOrEqual(0);
    await press(page, 'Close source');
    await expect(source(page)).toBeHidden();
    await expect(page.getByRole('button', { name, exact: true })).toBeFocused();
  }
});

for (const path of ['/#/orders', '/#/orders/WO-1042', '/#/cases/no-date-1044', '/#/cases/conflict-1048', '/#/cases/revision-rc07']) {
  test(`${path} also fits a phone before the web font arrives`, async ({ page }) => {
    // Never answering the font request keeps the fallback font on screen.
    await page.route('**/*.woff2', () => undefined);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(path, { waitUntil: 'commit' });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => [...document.fonts].some((f) => f.status === 'loaded'))).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    if (path === '/#/orders') return;
    await page.locator('.cite').first().click();
    await expect(source(page)).toBeVisible();
    if (await page.locator('.sheet-scroll').count()) expect(await sheetOverflow(page)).toBeLessThanOrEqual(0);
  });
}
