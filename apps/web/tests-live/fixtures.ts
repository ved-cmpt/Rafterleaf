import AxeBuilder from '@axe-core/playwright';
import { test as base, expect, type Page } from '@playwright/test';

/** Fails a test that throws in the page, or that calls anything but the site and the local API. */
export const test = base.extend<{ api: string; clean: undefined }>({
  /** Set in playwright.live.config.ts. */
  api: ['', { option: true }],
  clean: [
    async ({ page, baseURL, api }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('request', (r) => {
        if (![baseURL ?? '', api, 'data:', 'blob:'].some((allowed) => r.url().startsWith(allowed))) problems.push(`request to ${r.url()}`);
      });
      await use(undefined);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
export const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name });
export const strip = (page: Page) => page.getByRole('complementary', { name: 'About this workspace' });

/** Starts a workspace from the built-in demo, as a visitor would. */
export async function startLive(page: Page) {
  await page.goto('/#/orders');
  await press(page, 'Use the live server');
  await expect(strip(page)).toContainText('Live server · your own workspace, expires in 2 hours');
  await expect(page.getByRole('row', { name: /WO-1042/ })).toBeVisible();
}

export async function draftWithTag(page: Page) {
  await page.getByRole('link', { name: 'WO-1042', exact: true }).click();
  await press(page, 'Draft a follow-up');
  await page.getByRole('radio', { name: /P-204/ }).check();
  await press(page, 'Confirm P-204');
  await expect(page.getByRole('button', { name: 'Submit version 1 for review' })).toBeEnabled();
}

export async function submitAndReview(page: Page) {
  await draftWithTag(page);
  await press(page, 'Submit version 1 for review');
  await press(page, 'Switch to Jo and review');
  await expect(heading(page, 'Waiting for a decision: WO-1042, version 1')).toBeVisible();
}

export const savedToken = (page: Page) =>
  page.evaluate(() => (JSON.parse(sessionStorage.getItem('rafterleaf.live') ?? '{}') as { token: string }).token);

export async function fitsAndIsAccessible(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  for (const width of [360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `sideways scroll at ${width}px`).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${width}px ${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  }
}
