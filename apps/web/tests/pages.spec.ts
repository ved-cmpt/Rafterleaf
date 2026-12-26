import type { Page } from '@playwright/test';
import { expect, fits, fontsReady, openReview, test, WIDTHS } from './fixtures';

/* Each screen's own tests check its states. These are the pages and rules that belong to no single screen. */

for (const [name, path] of [['live server', '/#/live'], ['not found', '/#/orders/WO-9999'], ['no such page', '/#/nothing']] as const) {
  test(`${name}: fits every width and has no accessibility violations`, async ({ page }) => {
    await page.goto(path);
    await fits(page);
  });
}

test('a deep link survives a refresh', async ({ page }) => {
  await page.goto('/#/orders/WO-1044');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Install valve actuator');
  await expect(page).toHaveTitle(/WO-1044/);
});

test('every link inside the demo leads to a real page', async ({ page }) => {
  const seen = new Set<string>();
  const waiting = ['#/overview'];
  for (let href = waiting.pop(); href; href = waiting.pop()) {
    if (seen.has(href)) continue;
    seen.add(href);
    await page.goto(`/${href}`);
    await expect(page.getByRole('heading', { level: 1 }), href).not.toHaveText('Page not found');
    const links = await page.locator('a[href^="#/"]').evaluateAll((all) => all.map((a) => a.getAttribute('href') ?? ''));
    waiting.push(...links.filter((l) => !seen.has(l)));
  }
  // Ten orders, three question pages, four runs, the five other screens and the landing page.
  expect(seen.size).toBeGreaterThan(22);
});

const sheetOverflow = (page: Page) =>
  page.locator('.sheet-scroll').first().evaluate((el) => el.scrollWidth - el.clientWidth);
const pageOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const openDates = (page: Page) => page.getByRole('button', { name: /^Open source: PO-/ }).first().click();

test('the cited delivery dates are readable on a phone without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const path of ['/#/orders/WO-1042', '/#/cases/no-date-1044']) {
    await page.goto(path);
    await openDates(page);
    await expect(page.locator('.sheet-scroll')).toBeVisible();
    await fontsReady(page);
    expect(await sheetOverflow(page), path).toBeLessThanOrEqual(0);
  }
});

for (const path of ['/', '/#/overview', '/#/orders', '/#/orders/WO-1042', '/#/cases/no-date-1044', '/#/cases/conflict-1048', '/#/report', '/#/runs']) {
  test(`${path} also fits a phone before the web font arrives`, async ({ page }) => {
    // Never answering the font request keeps the fallback font on screen.
    await page.route('**/*.woff2', () => undefined);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(path, { waitUntil: 'commit' });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => [...document.fonts].some((f) => f.status === 'loaded'))).toBe(false);
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
    if (/WO-1042|no-date/.test(path)) {
      await openDates(page);
      expect(await sheetOverflow(page)).toBeLessThanOrEqual(0);
    }
  });
}

test('search, the profile menu and the label stay in one row at every width', async ({ page }) => {
  await openReview(page); // the waiting count makes the menus as wide as they get
  await fontsReady(page);
  for (const width of [...WIDTHS, 414, 640, 900, 960, 961, 1180, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await pageOverflow(page), `${width}px`).toBeLessThanOrEqual(0);
    await expect(page.getByRole('button', { name: /Switch person/ })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeInViewport({ ratio: 1 });
    const top = await page.locator('.top').boundingBox();
    expect(top?.height, `top bar on one line at ${width}px`).toBeLessThan(70);
    await expect(page.locator('.label, .phone-label').locator('visible=true')).toHaveText(/sample responses/i);
  }
});
