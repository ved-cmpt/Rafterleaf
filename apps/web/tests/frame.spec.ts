import type { Page } from '@playwright/test';
import { expect, fits, openReview, submitFollowUp, test } from './fixtures';

const PHONE = { width: 390, height: 844 };
const search = (page: Page) => page.getByRole('dialog', { name: 'Search' });
const result = (page: Page, name: string | RegExp) => search(page).getByRole('option', { name });
const profile = (page: Page) => page.getByRole('button', { name: /Switch person/ });
const menu = (page: Page) => page.getByRole('group', { name: 'Profile menu' });

test('search works with the keyboard alone', async ({ page }) => {
  await page.goto('/#/history');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Control+k');
  const field = search(page).getByRole('combobox');
  await expect(field).toBeFocused();
  // It offers the four guided questions, and says how each one ends.
  await expect(result(page, /\?/)).toHaveCount(4);
  await expect(result(page, /What is holding up WO-1042/)).toContainText('Needs input');

  for (const [typed, found] of [['PO-318', 'WO-1042 Replace pump seal'], ['V-307', 'WO-1044 Install valve actuator'], ['gasket', 'WO-1043 Fit pump gasket set'], ['wo-1047', 'WO-1047 Replace cable tray covers']] as const) {
    await field.fill(typed);
    await expect(result(page, /^WO-/)).toHaveText([found]);
  }

  await field.fill('zzz');
  await expect(search(page).getByText('No match. Try a work order, purchase order or tag.')).toBeVisible();
  await expect(result(page, /./)).toHaveCount(0);

  await field.fill('');
  await expect(result(page, /What is holding up/)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(result(page, 'What must a delivery follow-up include?')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(search(page)).toHaveCount(0);
  await expect(page).toHaveURL(/cases\/revision-rc07$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

  await page.keyboard.press('Meta+k');
  await expect(search(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(search(page)).toHaveCount(0);
});

test('search opens from its box, and gives focus back to it', async ({ page }) => {
  await page.goto('/#/orders');
  const box = page.getByRole('button', { name: 'Search or pick a question' });
  await box.click();
  await expect(search(page).getByRole('combobox')).toBeFocused();
  await fits(page);
  await page.keyboard.press('Escape');
  await expect(box).toBeFocused();
});

test('a confirmed tag settles the guided question in search too', async ({ page }) => {
  await submitFollowUp(page);
  await page.keyboard.press('Control+k');
  await expect(result(page, /What is holding up WO-1042/)).toContainText('Answered');
  await search(page).getByRole('combobox').fill('P-204');
  await expect(result(page, /^WO-/)).toHaveText(['WO-1042 Replace pump seal']);
});

test('the profile menu switches person and resets the demo', async ({ page }) => {
  await openReview(page);
  await expect(profile(page)).toContainText('Jo');
  await profile(page).click();
  await expect(menu(page).getByRole('button', { name: /^Jo/ })).toHaveAttribute('aria-pressed', 'true');
  await fits(page);
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  await expect(profile(page)).toBeFocused();

  await page.keyboard.press('Enter');
  await menu(page).getByRole('button', { name: /^Alex/ }).click();
  await expect(profile(page)).toContainText('Alex');
  await expect(page.getByRole('status').filter({ hasText: 'Now acting as Alex, coordinator.' })).toHaveCount(1);

  await profile(page).click();
  await menu(page).getByRole('button', { name: 'Reset demo' }).click();
  await expect(page).toHaveURL(/overview$/);
  await expect(page.getByRole('status').filter({ hasText: 'Demo reset. All changes were cleared.' })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Review', exact: true })).toBeVisible();
});

test('the menu closes when you click or tab away', async ({ page }) => {
  await page.goto('/#/history');
  await profile(page).click();
  await page.getByRole('heading', { level: 1 }).click();
  await expect(menu(page)).toHaveCount(0);
  await profile(page).click();
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab');
  await expect(menu(page)).toHaveCount(0);
});

test('the sidebar shows what is waiting and which page is open', async ({ page }) => {
  await submitFollowUp(page);
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link', { name: 'Work orders' })).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('link', { name: 'Review 1 waiting' }).click();
  await expect(nav.locator('[aria-current="page"]')).toHaveText(/^Review/);
});

test.describe('on a phone', () => {
  test.use({ viewport: PHONE });

  test('the tab bar and the profile menu reach every page', async ({ page }) => {
    await page.goto('/#/overview');
    const bar = page.getByRole('navigation', { name: 'Main' });
    await expect(bar.getByRole('link')).toHaveText(['Overview', 'Orders', 'Review', 'History', 'AI runs']);
    for (const [name, path] of [['Orders', 'orders'], ['Review', 'review'], ['History', 'history'], ['AI runs', 'runs'], ['Overview', 'overview']] as const) {
      await bar.getByRole('link', { name }).click();
      await expect(page).toHaveURL(new RegExp(`#/${path}$`));
      await expect(bar.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
      await expect(page.getByText(path === 'runs' ? 'Recorded AI runs' : 'Demo with sample responses and fictional data').locator('visible=true').first()).toBeVisible();
    }
    // Deliveries has no tab of its own, so the overview has to lead there.
    await page.locator('main a[href="#/report"]').first().click();
    await expect(page).toHaveURL(/report$/);

    await profile(page).click();
    await expect(menu(page).getByRole('button')).toHaveText([/Alex/, /Jo/, /Go live/, /Reset demo/]);
    await menu(page).getByRole('button', { name: /^Jo/ }).click();
    await expect(profile(page)).toHaveAccessibleName('Jo, supervisor. Switch person');
  });

  test('a source opens as a sheet, holds the focus and gives it back', async ({ page }) => {
    await page.goto('/#/orders/WO-1042');
    const panel = page.getByRole('region', { name: 'Source record' });
    await expect(panel).toHaveCount(0);
    const clause = page.getByRole('button', { name: 'Open source: RC-07 rev 3, page 2, clause 4' });
    await clause.click();
    await expect(panel.getByRole('heading', { name: 'Receiving procedure' })).toBeFocused();
    await expect(panel.locator('mark')).toHaveText('A delivery follow-up must include the purchase order number and equipment tag.');
    await expect(panel).toBeInViewport();
    // The answer behind the sheet cannot be reached by accident.
    await expect(page.locator('.split > .stack')).toHaveAttribute('inert');
    await panel.getByRole('button', { name: 'PO-318' }).click();
    await expect(panel.getByRole('row', { name: /8 \(cited row\)/ })).toBeVisible();
    await panel.getByRole('button', { name: 'Close source' }).click();
    await expect(panel).toHaveCount(0);
    await expect(clause).toBeFocused();
    await clause.click();
    await page.keyboard.press('Escape');
    await expect(clause).toBeFocused();
  });
});

test('reduced motion turns every animation off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#/overview');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const moving = await page.evaluate(() =>
    [...document.querySelectorAll('*')].filter((el) => {
      const { animationName, transitionDuration } = getComputedStyle(el);
      return animationName !== 'none' || transitionDuration.split(',').some((d) => parseFloat(d) > 0);
    }).length,
  );
  expect(moving).toBe(0);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('auto');
});
