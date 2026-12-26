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
export const label = (page: Page) => page.locator('.label, .phone-label').locator('visible=true');
export const nav = (page: Page, name: string | RegExp) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });

/** Acts as another person through the profile menu. */
export async function actAs(page: Page, name: string) {
  await page.getByRole('button', { name: /Switch person/ }).click();
  await page.getByRole('group', { name: 'Profile menu' }).getByRole('button', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('button', { name: /Switch person/ })).toContainText(name);
}

/** Starts a workspace from the built-in demo, as a visitor would. */
export async function startLive(page: Page) {
  await page.goto('/#/orders');
  await page.getByRole('button', { name: /Go live/ }).click();
  await expect(label(page)).toHaveText('Live server, expires in 2 hours');
  await expect(page).toHaveURL(/live\/overview$/);
  await expect(heading(page, /need attention$/)).toBeVisible();
}

export async function draftWithTag(page: Page) {
  await page.goto('/#/live/orders/WO-1042');
  await page.getByRole('radio', { name: /P-204/ }).check();
  await press(page, 'Confirm P-204');
  await expect(page.getByRole('button', { name: 'Submit for approval' })).toBeEnabled();
}

export async function submitAndReview(page: Page) {
  await draftWithTag(page);
  await press(page, 'Submit for approval');
  await press(page, 'Continue as Jo');
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
}

export const savedToken = (page: Page) =>
  page.evaluate(() => (JSON.parse(sessionStorage.getItem('rafterleaf.live') ?? '{}') as { token: string }).token);

export async function fitsAndIsAccessible(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `sideways scroll at ${width}px`).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${width}px ${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  }
}
