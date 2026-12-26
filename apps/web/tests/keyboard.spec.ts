import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import { tabAndPress } from './steps';

test('WO-1042 can be completed with the keyboard alone', async ({ page }) => {
  const press = (target: Locator, key?: string) => tabAndPress(page, target, key);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const po = button('Open source: PO-318, Deliveries row 8');

  await page.goto('/#/orders/WO-1042');
  await press(button('Skip to main content'));
  await expect(page.getByRole('main')).toBeFocused();
  await press(po);
  await expect(page.getByRole('heading', { name: 'Purchase order PO-318' })).toBeFocused();
  await press(button('Back to the answer'));
  await expect(po).toBeFocused();
  await press(page.getByRole('radio', { name: /P-204/ }), 'Space');
  await press(button('Confirm P-204'));
  await expect(page.getByRole('heading', { name: 'Ask receiving to confirm the date' })).toBeFocused();
  await press(button('Submit for approval'));
  await expect(page.getByRole('heading', { name: 'Waiting for Jo' })).toBeFocused();
  await press(button('Continue as Jo'));
  await press(button('Approve'));
  await press(button('Approve version 1'));
  await expect(page.getByRole('heading', { name: /^Approved: WO-1042/ })).toBeFocused();
});

test('the cases, the deliveries and a lost reply work with the keyboard alone', async ({ page }) => {
  const press = (target: Locator, key?: string) => tabAndPress(page, target, key);
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
  const heading = (name: string | RegExp) => page.getByRole('heading', { name });
  const link = (name: string | RegExp) => page.getByRole('main').getByRole('link', { name }).first();

  await page.goto('/#/cases/revision-rc07');
  const old = button('Open source: RC-07 rev 2, page 2, clause 4').first();
  await press(old);
  await page.keyboard.press('Escape');
  await expect(old).toBeFocused();
  await press(link(/Where should the spare seal kits/));
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByText('Conflict', { exact: true }).first()).toBeVisible();

  await press(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Deliveries' }));
  await press(page.getByRole('main').locator('a[href="#/orders/WO-1042"]').last());
  await expect(page).toHaveURL(/orders\/WO-1042$/);

  await press(page.getByRole('radio', { name: /P-204/ }), 'Space');
  await press(button('Confirm P-204'));
  await press(button('Submit for approval'));
  await press(button('Continue as Jo'));
  await press(page.locator('summary').filter({ hasText: 'Try a problem' }));
  const lose = page.getByRole('checkbox', { name: /lose the reply/i });
  await press(lose, 'Space');
  await expect(lose).toBeChecked();
  // The checkbox comes after the decision, so this goes round once.
  await press(button('Approve'));
  await press(button('Approve version 1'));
  await expect(heading(/^No reply: WO-1042/)).toBeFocused();
  await press(button('Retry the save'));
  await expect(heading(/^Approved: WO-1042/)).toBeFocused();
});
