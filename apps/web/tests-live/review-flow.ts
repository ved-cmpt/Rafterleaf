import type { Page } from '@playwright/test';
import { expect, press } from './fixtures';

export const menuLink = (page: Page, name: string | RegExp) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
export const checks = (page: Page) => page.locator('.review-checks > li');

/** Starts a workspace from its own page. */
export async function startWorkspace(page: Page) {
  await page.goto('/#/live');
  await press(page, 'Start a live workspace');
  await expect(page.getByRole('heading', { level: 1, name: /need attention$/ })).toBeVisible();
}

/** Submits a follow-up as Alex. An order without a tag gets P-204. */
export async function submitLive(page: Page, orderId = 'WO-1042') {
  await page.goto(`/#/live/orders/${orderId}`);
  const submit = page.getByRole('button', { name: 'Submit for approval', exact: true });
  const tag = page.getByRole('radio', { name: /P-204/ });
  const write = page.getByRole('button', { name: 'Write the request', exact: true });
  await expect(submit.or(tag).or(write)).toBeVisible();
  if (await tag.count()) {
    await tag.check();
    await press(page, 'Confirm P-204');
  } else if (await write.count()) await write.click();
  await submit.click();
  await expect(menuLink(page, /^Review.*\d waiting$/)).toBeVisible();
}

/** Opens the review of WO-1042 as Jo. */
export async function reviewAsJo(page: Page) {
  await submitLive(page);
  await menuLink(page, /^Review/).click();
  await press(page, 'Continue as Jo');
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
}
