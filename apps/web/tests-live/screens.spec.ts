import type { Page } from '@playwright/test';
import { draftWithTag, expect, fitsAndIsAccessible, heading, label, nav, press, savedToken, startLive, submitAndReview, test } from './fixtures';

const SCREENS: Record<string, (page: Page, api: string) => Promise<unknown>> = {
  overview: startLive,
  'work orders': async (page) => {
    await startLive(page);
    await nav(page, 'Work orders').click();
    await expect(page.locator('tbody tr')).toHaveCount(10);
  },
  'an order without a tag': async (page) => {
    await startLive(page);
    await page.goto('/#/live/orders/WO-1042');
    await expect(page.getByRole('radio', { name: /P-204/ })).toBeVisible();
  },
  'an order with a draft': async (page) => {
    await startLive(page);
    await draftWithTag(page);
  },
  'an order with a clause open': async (page) => {
    await startLive(page);
    await page.goto('/#/live/orders/WO-1048');
    await expect(page.getByText('Revision 2 is also in effect')).toBeVisible();
  },
  'a question': async (page) => {
    await startLive(page);
    await page.goto('/#/live/cases/revision-rc07');
    await expect(page.getByRole('region', { name: 'Source record' })).toBeVisible();
  },
  'a review to decide on': async (page) => {
    await startLive(page);
    await submitAndReview(page);
    await press(page, 'Send back');
  },
  'an approved follow-up': async (page) => {
    await startLive(page);
    await submitAndReview(page);
    await press(page, 'Approve');
    await press(page, 'Approve version 1');
    await expect(heading(page, /^Approved/)).toBeVisible();
  },
  history: async (page) => {
    await startLive(page);
    await nav(page, 'History').click();
    await expect(page.getByText(/started the workspace/)).toBeVisible();
  },
  deliveries: async (page) => {
    await startLive(page);
    await nav(page, 'Deliveries').click();
    await expect(page.getByRole('main').locator('a[href="#/live/orders/WO-1042"]').first()).toBeVisible();
  },
  'an ended workspace with typed text': async (page, api) => {
    await startLive(page);
    await draftWithTag(page);
    await page.getByLabel('Request to receiving').fill('Something new.');
    await page.request.delete(`${api}/api/v1/session`, { headers: { Authorization: `Bearer ${await savedToken(page)}` } });
    await press(page, 'Save draft');
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(label(page)).toHaveText('Live server, this workspace has ended');
  },
};

for (const [name, show] of Object.entries(SCREENS)) {
  test(`live ${name}: fits every width and has no accessibility violations`, async ({ page, api }) => {
    await show(page, api);
    await fitsAndIsAccessible(page);
    if (process.env.SHOTS) {
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.screenshot({ path: `${process.env.SHOTS}/live-${name.replaceAll(' ', '-')}-${width}.png`, fullPage: true });
      }
    }
  });
}
