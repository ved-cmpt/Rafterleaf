import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

async function toReview(page: Page) {
  await page.goto('/#/orders/WO-1042');
  await button(page, 'Draft a follow-up');
  await page.getByRole('radio', { name: /P-204/ }).check();
  await button(page, 'Confirm P-204');
  await button(page, 'Submit version 1 for review');
}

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
    await toReview(page);
    await page.getByRole('link', { name: /^Review/ }).click();
  },
  'review, returning': async (page) => {
    await toReview(page);
    await button(page, 'Switch to Jo and review');
    await button(page, 'Return with a reason');
  },
  'review, empty': (page) => page.goto('/#/review'),
  history: (page) => page.goto('/#/history'),
  'not found': (page) => page.goto('/#/orders/WO-9999'),
};

for (const [name, open] of Object.entries(VIEWS)) {
  test(`${name}: fits every width and has no accessibility violations`, async ({ page }) => {
    await open(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    for (const width of [360, 768, 1440]) {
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
  await expect(rows).toHaveCount(9);
  await page.getByRole('radio', { name: 'Needs attention (3)' }).check();
  await expect(rows).toHaveCount(3);
  await page.getByRole('searchbox').fill('po-318');
  await expect(rows).toHaveCount(1);
  await page.getByRole('searchbox').fill('zzz');
  await button(page, 'Clear search and filter');
  await expect(rows).toHaveCount(9);
});

test('the cited delivery dates are readable on a phone without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const path of ['/', '/#/orders/WO-1042']) {
    await page.goto(path);
    const hidden = await page.locator('.sheet-scroll').evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(hidden, path).toBeLessThanOrEqual(0);
  }
});
