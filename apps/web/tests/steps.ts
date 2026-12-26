import { expect, type Locator, type Page } from '@playwright/test';

/* Steps that the specs for orders share. Decisions are made on the review page. */

export const REASON = 'Ask which carrier has the kit.';
export const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
export const openOrder = (page: Page, id = 'WO-1042') => page.goto(`/#/orders/${id}`);

export async function sendBack(page: Page, version = 1) {
  await press(page, 'Send back');
  await page.getByLabel('What should Alex change?').fill(REASON);
  await press(page, `Send version ${version} back`);
}

export async function approve(page: Page, version = 1) {
  await press(page, 'Approve');
  await press(page, `Approve version ${version}`);
}

const openProblems = (page: Page) => page.getByText('Try a problem', { exact: true }).click();

export async function moveDate(page: Page) {
  await openProblems(page);
  await press(page, 'Move PO-318 from May 21 to May 26');
}

export async function approveWithoutReply(page: Page) {
  await openProblems(page);
  await page.getByRole('checkbox', { name: /Lose the reply after approval/ }).check();
  await approve(page);
}

/** A real click on what is seen there, also where a link covers its whole row. */
export async function clickOn(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error(`${target} is not on the page`);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

/** Reaches a control with Tab alone, checks that the focus is visible, and presses a key. */
export async function tabAndPress(page: Page, target: Locator, key = 'Enter') {
  await expect(target).toBeVisible();
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement)) {
      const visible = await target.evaluate((el) => [getComputedStyle(el), getComputedStyle(el, '::after')].some((s) => s.outlineStyle !== 'none'));
      expect(visible, 'focus is visible').toBe(true);
      return page.keyboard.press(key);
    }
  }
  throw new Error(`Could not reach ${target} with Tab`);
}
