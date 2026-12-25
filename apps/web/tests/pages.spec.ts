import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { approveVersion1, expect, fontsReady, openReview, submitFollowUp, test } from './fixtures';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

const VIEWS: Record<string, (page: Page) => Promise<unknown>> = {
  landing: (page) => page.goto('/'),
  orders: (page) => page.goto('/#/orders'),
  'order WO-1042': (page) => page.goto('/#/orders/WO-1042'),
  'order WO-1042, clause open': async (page) => {
    await page.goto('/#/orders/WO-1042');
    await button(page, 'Open source: RC-07 revision 3, page 2, clause 4');
  },
  'order WO-1042, tag missing': async (page) => {
    await page.goto('/#/orders/WO-1042');
    await button(page, 'Draft a follow-up');
  },
  'order WO-1045': (page) => page.goto('/#/orders/WO-1045'),
  'review, author blocked': async (page) => {
    await submitFollowUp(page);
    await page.getByRole('link', { name: /^Review/ }).click();
  },
  'review, returning': async (page) => {
    await openReview(page);
    await button(page, 'Return with a reason');
  },
  'order WO-1048': (page) => page.goto('/#/orders/WO-1048'),
  'case revision-rc07': (page) => page.goto('/#/cases/revision-rc07'),
  'case revision-rc07, old clause open': async (page) => {
    await page.goto('/#/cases/revision-rc07');
    await page.getByRole('button', { name: 'Open source: RC-07 revision 2, page 2, clause 4' }).first().click();
  },
  'case conflict-1048': (page) => page.goto('/#/cases/conflict-1048'),
  'case no-date-1044': (page) => page.goto('/#/cases/no-date-1044'),
  'weekly report': (page) => page.goto('/#/report'),
  'weekly report, one group': (page) => page.goto('/#/report/review'),
  'review, with simulations': openReview,
  'review, approval refused': async (page) => {
    await openReview(page);
    await button(page, 'Simulate: move PO-318 from May 21 to May 26');
    await approveVersion1(page);
    await expect(page.getByRole('heading', { name: /^Not approved/ })).toBeVisible();
  },
  'new version after the change': async (page) => {
    await openReview(page);
    await button(page, 'Simulate: move PO-318 from May 21 to May 26');
    await approveVersion1(page);
    await page.getByRole('link', { name: 'Switch to Alex and prepare version 2' }).click();
    await button(page, 'Prepare version 2');
  },
  'review, reply lost': async (page) => {
    await openReview(page);
    await page.getByRole('checkbox', { name: /lose the reply/ }).check();
    await approveVersion1(page);
    await expect(page.getByRole('heading', { name: /^No reply/ })).toBeVisible();
  },
  'review, empty': (page) => page.goto('/#/review'),
  history: (page) => page.goto('/#/history'),
  'AI runs': (page) => page.goto('/#/runs'),
  'AI run delivery-1042': (page) => page.goto('/#/runs/delivery-1042'),
  'AI run revision-rc07, with its repair': (page) => page.goto('/#/runs/revision-rc07'),
  'AI run conflict-1048': (page) => page.goto('/#/runs/conflict-1048'),
  'AI run no-date-1044': (page) => page.goto('/#/runs/no-date-1044'),
  'live server': (page) => page.goto('/#/live'),
  'not found': (page) => page.goto('/#/orders/WO-9999'),
};

for (const [name, open] of Object.entries(VIEWS)) {
  test(`${name}: fits every width and has no accessibility violations`, async ({ page }) => {
    await open(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await fontsReady(page);
    for (const width of [360, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `sideways scroll at ${width}px`).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${width}px ${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    }
  });
}

test('a deep link survives a refresh', async ({ page }) => {
  await page.goto('/#/orders/WO-1044');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('WO-1044 Install valve actuator');
});

test('every link inside the demo leads to a real page', async ({ page }) => {
  await page.goto('/#/orders');
  const links = await page.locator('a[href^="#/"]').evaluateAll((all) => [...new Set(all.map((a) => a.getAttribute('href')))]);
  expect(links.length).toBeGreaterThan(9);
  for (const href of links) {
    await page.goto(`/${href}`);
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Page not found');
  }
});

test('search and filters narrow the list and recover from no match', async ({ page }) => {
  await page.goto('/#/orders');
  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(10);
  await page.getByRole('radio', { name: 'Needs attention (4)' }).check();
  await expect(rows).toHaveCount(4);
  await page.getByRole('searchbox').fill('po-318');
  await expect(rows).toHaveCount(1);
  await page.getByRole('searchbox').fill('zzz');
  await button(page, 'Clear search and filter');
  await expect(rows).toHaveCount(10);
});

const sheetOverflow = (page: Page) =>
  page.locator('.sheet-scroll').evaluate((el) => el.scrollWidth - el.clientWidth);
const pageOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const PHONE_PATHS = ['/', '/#/orders/WO-1042', '/#/cases/no-date-1044'];

test('the cited delivery dates are readable on a phone without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const path of PHONE_PATHS) {
    await page.goto(path);
    await expect(page.locator('.sheet-scroll')).toBeVisible();
    await fontsReady(page);
    expect(await sheetOverflow(page), path).toBeLessThanOrEqual(0);
  }
});

for (const path of [...PHONE_PATHS, '/#/orders', '/#/report', '/#/cases/conflict-1048']) {
  test(`${path} also fits a phone before the web font arrives`, async ({ page }) => {
    // Never answering the font request keeps the fallback font on screen.
    await page.route('**/*.woff2', () => undefined);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(path, { waitUntil: 'commit' });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => [...document.fonts].some((f) => f.status === 'loaded'))).toBe(false);
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
    if (PHONE_PATHS.includes(path)) expect(await sheetOverflow(page)).toBeLessThanOrEqual(0);
  });
}

test('the header keeps Reset demo beside the product name at every width', async ({ page }) => {
  await openReview(page); // the review count makes the menu as wide as it gets
  await fontsReady(page);
  for (const width of [360, 414, 640, 768, 900, 1024, 1152, 1279, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const top = async (selector: string) => {
      const box = await page.locator(selector).boundingBox();
      if (!box) throw new Error(selector);
      return box.y + box.height / 2;
    };
    expect(Math.abs((await top('.bar .reset')) - (await top('.bar .wordmark'))), `${width}px`).toBeLessThan(6);
    expect(await pageOverflow(page), `${width}px`).toBeLessThanOrEqual(0);
    const nav = await page.locator('.bar nav').boundingBox();
    expect(nav?.height, `menu on one line at ${width}px`).toBeLessThan(50);
  }
});
