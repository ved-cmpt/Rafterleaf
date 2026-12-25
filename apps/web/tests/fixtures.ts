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
    await document.fonts.load('1em "Archivo Variable"');
    await document.fonts.ready;
  });
}

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

/** Drafts and submits version 1 of the WO-1042 follow-up as the coordinator. */
export async function submitFollowUp(page: Page) {
  await page.goto('/#/orders/WO-1042');
  await press(page, 'Draft a follow-up');
  await page.getByRole('radio', { name: /P-204/ }).check();
  await press(page, 'Confirm P-204');
  await press(page, 'Submit version 1 for review');
}

export async function openReview(page: Page) {
  await submitFollowUp(page);
  await press(page, 'Switch to Jo and review');
}

export async function approveVersion1(page: Page) {
  await press(page, 'Approve');
  await press(page, 'Approve version 1');
}
