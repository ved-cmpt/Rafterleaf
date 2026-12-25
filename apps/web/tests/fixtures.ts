import { test as base, expect, type Page } from '@playwright/test';

/** Fails any test that logs an error or calls another host. */
export const test = base.extend<{ clean: undefined }>({
  clean: [
    async ({ page, baseURL }, use) => {
      const problems: string[] = [];
      page.on('console', (m) => {
        if (m.type() === 'error') problems.push(m.text());
      });
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('request', (r) => {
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
