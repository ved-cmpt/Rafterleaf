import type { Page, Route } from '@playwright/test';
import { API, approveVersion1, expect, openReview, test } from './fixtures';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const goLive = (page: Page) => page.getByRole('button', { name: /Go live/ });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Retry-After' };
const healthy = (page: Page) => page.route(`${API}/health/live`, (route) => route.fulfill({ headers: cors, json: { status: 'ok' } }));
const refusal = (route: Route, status: number, code: string, wait: number) =>
  route.fulfill({ status, headers: { ...cors, 'Retry-After': String(wait) }, json: { code, message: 'x', traceId: 'x', fields: [] } });

async function ask(page: Page) {
  await page.goto('/#/orders');
  await goLive(page).click();
}

async function demoStillWorks(page: Page) {
  await page.getByRole('link', { name: 'Work orders' }).click();
  await page.getByRole('main').getByRole('link', { name: /Install valve actuator/ }).click();
  await button(page, 'Write the request').click();
  await button(page, 'Submit for approval').click();
  await expect(page.getByRole('heading', { name: 'Waiting for Jo' })).toBeVisible();
}

test('the built-in demo makes no request outside its own address', async ({ page, baseURL }) => {
  const outside: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).origin !== baseURL) outside.push(r.url());
  });
  await page.goto('/');
  for (const path of ['overview', 'orders', 'cases/revision-rc07', 'cases/conflict-1048', 'cases/no-date-1044', 'report', 'review', 'history', 'runs', 'runs/delivery-1042', 'live']) {
    await page.goto(`/#/${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  await openReview(page);
  await approveVersion1(page);
  await expect(page.getByText(/FU-1042/).first()).toBeVisible();
  await page.getByRole('button', { name: /Switch person/ }).click();
  await button(page, 'Reset demo').click();
  await page.waitForLoadState('networkidle');
  expect(outside).toEqual([]);
});

test.describe('starting the live server', () => {
  test.use({ usesApi: true });

  test('a server that never answers: honest waiting, a working demo, then a clear end after 90 seconds', async ({ page }) => {
    await page.clock.install();
    await page.route(`${API}/**`, () => undefined);
    await ask(page);
    await expect(page.getByText('It sleeps when nobody uses it, and waking it can take about a minute.')).toBeVisible();
    await page.clock.runFor(20_000);
    await expect(page.getByText('20 seconds so far.')).toBeVisible();
    await demoStillWorks(page);
    await expect(page.getByRole('button', { name: /^Waking server, 2\d s ?Cancel$/ })).toBeVisible();
    await page.clock.runFor(60_000);
    await expect(page.getByRole('button', { name: /^Waking server, 8\d s ?Cancel$/ })).toBeVisible();
    await page.clock.runFor(15_000);
    await page.getByRole('link', { name: /Live did not start/ }).click();
    await expect(page.getByRole('alert')).toContainText('The live server did not answer within 90 seconds.');
    await page.getByRole('link', { name: 'Return to the built-in demo' }).click();
    await expect(page).toHaveURL(/overview$/);
    await expect(page.getByRole('link', { name: 'Review 1 waiting' })).toBeVisible();
  });

  test('waiting can be cancelled', async ({ page }) => {
    let calls = 0;
    await page.route(`${API}/**`, () => void calls++);
    await ask(page);
    await page.getByRole('main').getByRole('button', { name: 'Cancel' }).click();
    await expect(button(page, 'Start a live workspace')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await demoStillWorks(page);
    expect(calls).toBe(1);
  });

  test('a server that wakes after two failed tries still starts', async ({ page }) => {
    await page.clock.install();
    let tries = 0;
    await page.route(`${API}/health/live`, (route) => (++tries < 3 ? route.abort('connectionrefused') : route.fulfill({ headers: cors, json: { status: 'ok' } })));
    await page.route(`${API}/api/v1/demo/sessions`, (route) => refusal(route, 503, 'demo_busy', 600));
    await ask(page);
    for (const n of [1, 2]) {
      await expect.poll(() => tries).toBe(n);
      await page.clock.runFor(3_100);
    }
    await expect(page.getByRole('alert')).toContainText('Every live workspace is in use. Try again in 10 minutes.');
    expect(tries).toBe(3);
  });

  test('429: too many workspaces from one network', async ({ page }) => {
    await healthy(page);
    await page.route(`${API}/api/v1/demo/sessions`, (route) => refusal(route, 429, 'too_many_workspaces', 600));
    await ask(page);
    await expect(page.getByRole('alert')).toContainText('Too many live workspaces were started from your network in the last hour. Try again in 10 minutes.');
    await demoStillWorks(page);
  });

  test('503: the database does not answer after three tries', async ({ page }) => {
    await page.clock.install();
    await healthy(page);
    let tries = 0;
    await page.route(`${API}/api/v1/demo/sessions`, (route) => {
      tries++;
      return refusal(route, 503, 'unavailable', 5);
    });
    await ask(page);
    for (const n of [1, 2]) {
      await expect.poll(() => tries).toBe(n);
      await page.clock.runFor(5_100);
    }
    await expect(page.getByRole('alert')).toContainText('The live server cannot reach its database right now.');
    expect(tries).toBe(3);
  });

  test('no network', async ({ page, context }) => {
    await page.goto('/#/orders');
    await context.setOffline(true);
    await goLive(page).click();
    await expect(page.getByRole('alert')).toContainText('This device is offline.');
    await demoStillWorks(page);
  });
});
