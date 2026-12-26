import AxeBuilder from '@axe-core/playwright';
import { test as base, expect, type Page } from '@playwright/test';

/** The hosted API. Tests answer for it, so nothing here ever reaches it. */
export const API = 'https://rafterleaf-api.onrender.com';

/** Fails any test that logs an error or calls another host. */
export const test = base.extend<{ usesApi: boolean; clean: undefined }>({
  usesApi: [false, { option: true }],
  clean: [
    async ({ page, baseURL, usesApi }, use) => {
      const problems: string[] = [];
      page.on('console', (m) => {
        // The browser logs every refused call, which the API tests cause on purpose.
        if (m.type() === 'error' && !(usesApi && /Failed to load resource/.test(m.text()))) problems.push(m.text());
      });
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('request', (r) => {
        if (usesApi && r.url().startsWith(API)) return;
        if (baseURL && !r.url().startsWith(baseURL) && !r.url().startsWith('data:')) problems.push(`request to ${r.url()}`);
      });
      await use(undefined);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Resolves once the web font is loaded and used, so layout can be measured. */
export async function fontsReady(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.load('1em "Red Hat Text Variable"');
    await document.fonts.ready;
  });
}

export const WIDTHS = [360, 390, 768, 1024, 1440];

/** One heading, no sideways scrolling and no accessibility violations at every width. */
export async function fits(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await fontsReady(page);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `sideways scroll at ${width}px`).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${width}px ${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  }
}

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

/** Confirms the tag and submits version 1 of the WO-1042 follow-up as the coordinator. */
export async function submitFollowUp(page: Page) {
  await page.goto('/#/orders/WO-1042');
  const tag = page.getByRole('radio', { name: /P-204/ });
  if (await tag.count()) await tag.check();
  await press(page, 'Confirm P-204');
  await press(page, 'Submit for approval');
}

export async function openReview(page: Page) {
  await submitFollowUp(page);
  await press(page, 'Continue as Jo');
}

export async function approveVersion1(page: Page) {
  await press(page, 'Approve');
  await press(page, 'Approve version 1');
}
