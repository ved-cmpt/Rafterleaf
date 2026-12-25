import type { Page } from '@playwright/test';
import { draftWithTag, expect, fitsAndIsAccessible, heading, press, savedToken, startLive, submitAndReview, test } from './fixtures';

const open = async (page: Page, link: string) => page.getByRole('link', { name: link, exact: true }).click();

const SCREENS: Record<string, (page: Page, api: string) => Promise<unknown>> = {
  'work orders': startLive,
  'an order with a draft': async (page) => {
    await startLive(page);
    await open(page, 'WO-1042');
    await press(page, 'Draft a follow-up');
    await expect(page.getByRole('radio', { name: /P-204/ })).toBeVisible();
  },
  'an order with a clause open': async (page) => {
    await startLive(page);
    await open(page, 'WO-1048');
    await expect(page.getByText('Revision 2 is also in effect.')).toBeVisible();
  },
  'a review to decide on': async (page) => {
    await startLive(page);
    await submitAndReview(page);
    await press(page, 'Return with a reason');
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
    await open(page, 'History');
    await expect(page.getByText('started the workspace')).toBeVisible();
  },
  report: async (page) => {
    await startLive(page);
    await open(page, 'Report');
    await expect(page.locator('.number')).toHaveCount(4);
  },
  'an ended workspace with typed text': async (page, api) => {
    await startLive(page);
    await draftWithTag(page);
    await page.getByLabel('Request to receiving').fill('Something new.');
    await page.request.delete(`${api}/api/v1/session`, { headers: { Authorization: `Bearer ${await savedToken(page)}` } });
    await press(page, 'Save draft');
    await expect(page.getByRole('alert')).toBeVisible();
  },
};

for (const [name, show] of Object.entries(SCREENS)) {
  test(`live ${name}: fits every width and has no accessibility violations`, async ({ page, api }) => {
    await show(page, api);
    await fitsAndIsAccessible(page);
    if (process.env.SHOTS) {
      for (const width of [360, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.screenshot({ path: `${process.env.SHOTS}/live-${name.replaceAll(' ', '-')}-${width}.png`, fullPage: true });
      }
    }
  });
}
