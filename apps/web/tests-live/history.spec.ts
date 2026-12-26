import type { Page } from '@playwright/test';
import { expect, fitsAndIsAccessible, press, savedToken, test } from './fixtures';
import { menuLink, reviewAsJo, startWorkspace } from './review-flow';

const steps = (page: Page) => page.getByRole('main').getByRole('listitem');

test('the history is read from the database, and says who may see what', async ({ page }) => {
  await startWorkspace(page);
  await reviewAsJo(page);
  await press(page, 'Send back');
  await page.getByLabel('What should Alex change?').fill('Ask which carrier has the kit.');
  await press(page, 'Send version 1 back');
  await expect(page.getByRole('heading', { name: 'Sent back: WO-1042, version 1' })).toBeVisible();
  await menuLink(page, 'History').click();
  await expect(page.getByText('Jo, the supervisor, sees every step in this workspace.')).toBeVisible();
  await expect(steps(page).filter({ hasText: 'Alex started the workspace' })).toHaveCount(1);
  await expect(steps(page).filter({ hasText: 'confirmed the equipment tag' })).toContainText('P-204, Assets row 5');
  await expect(steps(page).filter({ hasText: 'Alex submitted version 1' }).getByRole('link', { name: 'WO-1042' })).toHaveAttribute('href', '#/live/orders/WO-1042');
  await expect(steps(page).filter({ hasText: 'Jo returned version 1' })).toContainText('Ask which carrier has the kit.');
  await expect(steps(page).first().locator('time')).toHaveText('9:00 a.m.');
});

test('refused steps are kept, and a long history is read page by page', async ({ page, api }) => {
  await startWorkspace(page);
  await reviewAsJo(page);
  // Real: Jo is a supervisor, so the server refuses to let Jo start a follow-up.
  const headers = { Authorization: `Bearer ${await savedToken(page)}` };
  const refused = await page.request.post(`${api}/api/v1/follow-ups`, { headers, data: { orderId: 'WO-1044' } });
  expect(refused.status()).toBe(403);
  for (let i = 0; i < 100; i++) {
    await page.request.put(`${api}/api/v1/session/persona`, { headers, data: { personId: i % 2 ? 'cy-jo' : 'cy-sam' } });
  }
  await menuLink(page, 'History').click();
  await expect(steps(page).filter({ hasText: 'Jo tried to start a follow-up draft and was refused' })).toContainText('This needs the role: coordinator.');
  expect(await steps(page).count()).toBeGreaterThan(100);
});

test('live history: fits every width and has no accessibility violations', async ({ page }) => {
  await startWorkspace(page);
  await reviewAsJo(page);
  await menuLink(page, 'History').click();
  await expect(page.getByText('started the workspace')).toBeVisible();
  await fitsAndIsAccessible(page);
});
