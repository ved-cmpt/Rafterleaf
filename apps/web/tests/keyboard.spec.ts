import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement)) {
      const outline = await target.evaluate((el) => getComputedStyle(el).outlineStyle);
      expect(outline, 'focus is visible').not.toBe('none');
      return;
    }
  }
  throw new Error(`Could not reach ${target} with Tab`);
}

test('WO-1042 can be completed with the keyboard alone', async ({ page }) => {
  const press = async (target: Locator, key = 'Enter') => {
    await tabTo(page, target);
    await page.keyboard.press(key);
  };
  const button = (name: string) => page.getByRole('button', { name, exact: true });

  await page.goto('/#/orders/WO-1042');
  await press(button('Skip to main content'));
  await expect(page.getByRole('main')).toBeFocused();
  await press(button('Open source: PO-318, Deliveries row 8'));
  await press(button('Back to where I was'));
  await expect(button('Open source: PO-318, Deliveries row 8')).toBeFocused();
  await press(button('Draft a follow-up'));
  await press(page.getByRole('radio', { name: /P-204/ }), 'Space');
  await press(button('Confirm P-204'));
  await expect(button('Submit version 1 for review')).toBeFocused();
  await page.keyboard.press('Enter');
  await press(button('Switch to Jo and review'));
  await press(button('Approve'));
  await press(button('Approve version 1'));
  await expect(page.getByRole('heading', { name: /^Approved: WO-1042/ })).toBeFocused();
});
