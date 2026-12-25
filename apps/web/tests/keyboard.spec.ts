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

test('the cases, the report and a lost reply work with the keyboard alone', async ({ page }) => {
  const press = async (target: Locator, key = 'Enter') => {
    await tabTo(page, target);
    await page.keyboard.press(key);
  };
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const heading = (name: string | RegExp) => page.getByRole('heading', { name });

  await page.goto('/#/orders');
  await press(page.getByRole('link', { name: 'What must a delivery follow-up include?' }));
  await expect(heading('What must a delivery follow-up include?')).toBeFocused();
  await press(button('Open source: RC-07 revision 2, page 2, clause 4').first());
  await page.keyboard.press('Escape');
  await expect(button('Open source: RC-07 revision 2, page 2, clause 4').first()).toBeFocused();
  await press(page.getByRole('link', { name: 'Where should the spare seal kits for WO-1048 be stored?' }));
  await expect(heading('Where should the spare seal kits for WO-1048 be stored?')).toBeFocused();

  await press(page.getByRole('link', { name: 'Report', exact: true }));
  await press(page.getByRole('link', { name: 'Forecast late: 1. Show the records' }));
  await expect(heading('Records: forecast late')).toBeFocused();
  await press(page.getByRole('link', { name: 'WO-1042' }));

  await press(button('Draft a follow-up'));
  await press(page.getByRole('radio', { name: /P-204/ }), 'Space');
  await press(button('Confirm P-204'));
  await expect(button('Submit version 1 for review')).toBeFocused();
  await page.keyboard.press('Enter');
  await press(button('Switch to Jo and review'));
  await press(page.getByRole('checkbox', { name: /lose the reply/ }), 'Space');
  await expect(page.getByRole('checkbox', { name: /lose the reply/ })).toBeChecked();
  await press(button('Approve'));
  await press(button('Approve version 1'));
  await expect(heading(/^No reply: WO-1042/)).toBeFocused();
  await press(button('Retry the save'));
  await expect(heading(/^Approved: WO-1042/)).toBeFocused();
});
