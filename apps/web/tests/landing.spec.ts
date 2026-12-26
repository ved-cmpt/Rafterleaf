import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, fits, fontsReady, test } from './fixtures';

const file = (path: string) => JSON.parse(readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8'));
const RUNS = ['delivery-1042', 'revision-rc07', 'conflict-1048', 'no-date-1044'];
const ask = (page: Page, question: string) => page.locator('summary', { hasText: question }).click();

test('landing: fits every width and has no accessibility violations', async ({ page }) => {
  await page.goto('/');
  await fits(page);
});

test('landing with every question open: fits every width and has no accessibility violations', async ({ page }) => {
  await page.goto('/');
  for (const summary of await page.locator('summary:not([inert] *)').all()) await summary.click();
  await fits(page);
});

test('the landing page leads into the demo, the work order and the AI runs', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Rafterleaf');
  await expect(page.getByRole('link', { name: 'Try the demo' })).toHaveCount(2);
  for (const link of await page.getByRole('link', { name: 'Try the demo' }).all()) await expect(link).toHaveAttribute('href', '#/overview');
  await expect(page.getByRole('link', { name: 'Open WO-1042' })).toHaveAttribute('href', '#/orders/WO-1042');
  await page.getByRole('link', { name: 'See four recorded AI runs' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('AI runs');
  await page.getByRole('link', { name: 'Rafterleaf' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('every link on the landing page leads to a real page', async ({ page }) => {
  await page.goto('/');
  const links = await page.locator('a[href^="#/"]').evaluateAll((all) => [...new Set(all.map((a) => a.getAttribute('href')))]);
  expect(links.length).toBeGreaterThan(9);
  for (const href of links) {
    await page.goto(`/${href}`);
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Page not found');
  }
});

test('all four guided cases open from the landing page', async ({ page }) => {
  for (const id of RUNS) {
    const { question } = file(`data/runs/${id}.json`);
    await page.goto('/');
    await ask(page, 'What can I ask in the demo?');
    await page.getByRole('link', { name: question, exact: true }).click();
    await expect(page).toHaveURL(id === 'delivery-1042' ? /#\/orders\/WO-1042$/ : new RegExp(`#/cases/${id}$`));
  }
});

test('the section buttons work with the keyboard and move focus to the section', async ({ page }) => {
  await page.goto('/');
  for (const [name, heading] of [
    ['Product', 'See late deliveries before the crew does'],
    ['How the AI works', 'An AI agent that has to show its work'],
    ['Questions', 'Questions'],
    ['See how the AI works', 'An AI agent that has to show its work'],
  ] as const) {
    await page.getByRole('button', { name, exact: true }).focus();
    await page.keyboard.press('Enter');
    const target = page.getByRole('heading', { name: heading });
    await expect(target).toBeFocused();
    await expect(target).toBeInViewport();
    await expect(page).toHaveURL(/\/$/);
  }
});

test('the pictures are hidden from the keyboard and screen readers, and described in words', async ({ page }) => {
  await page.goto('/');
  const pictures = page.locator('[inert][aria-hidden="true"]');
  await expect(pictures).toHaveCount(4);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /Open source/ })).toHaveCount(0);

  const reached: string[] = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      return el.closest('[inert]') ? 'inside a picture' : (el.textContent ?? '');
    });
    if (at === null) break;
    reached.push(at);
  }
  expect(reached).not.toContain('inside a picture');
  expect(reached).toContain('Open WO-1042');

  for (const text of [
    'The picture shows the work order page for WO-1042.',
    'The picture shows 8 purchase orders.',
    'The picture shows the page of the procedure',
    'The picture shows the follow-up for WO-1042.',
  ]) await expect(page.getByText(text)).toHaveCount(1);
});

const cutOff = (page: Page) =>
  page.locator('.landing-shot, .landing-shot .paper, .sheet-scroll').evaluateAll((all) =>
    all.filter((el) => el.getClientRects().length > 0 && el.scrollWidth > el.clientWidth).map((el) => el.className),
  );

test('nothing in the pictures is cut off sideways, on a phone or a wide screen', async ({ page }) => {
  await page.goto('/');
  await fontsReady(page);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await cutOff(page), `${width}px`).toEqual([]);
  }
  await expect(page.locator('.landing-window .sheet-scroll')).toBeVisible();
});

test('the landing page also fits a phone before the web font arrives', async ({ page }) => {
  // Never answering the font request keeps the fallback font on screen.
  await page.route('**/*.woff2', () => undefined);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => [...document.fonts].some((f) => f.status === 'loaded'))).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(await cutOff(page)).toEqual([]);
});

test('the landing page shows a recorded answer word for word', async ({ page }) => {
  const run = file('data/runs/revision-rc07.json');
  await page.goto('/');
  await ask(page, 'What does a real AI answer look like?');
  const shown = page.getByRole('figure');
  await expect(shown).toContainText('Recorded AI run, not live.');
  await expect(shown).toContainText(`${run.model.name}, prompt version ${run.promptVersion.slice(1)}, December 25, 2026`);
  await expect(shown.locator('li b')).toHaveText(run.claims.map((c: { text: string }) => c.text));
  await expect(page.getByText('No AI model is called')).toHaveCount(0);
  await shown.getByRole('link', { name: 'See each step' }).click();
  await expect(page).toHaveURL(/#\/runs\/revision-rc07$/);
});

test('the landing page says what is real', async ({ page }) => {
  await page.goto('/');
  for (const [question, answer] of [
    ['Is the data real?', 'its people and its records are fictional'],
    ['Does the demo call an AI model?', 'sample responses built from the records by fixed rules'],
    ['Is there a real backend?', 'in your own workspace for two hours. It runs no AI model.'],
    ['Does approving something contact anyone?', 'Nobody is contacted, and no work is authorized.'],
  ] as const) {
    await ask(page, question);
    await expect(page.locator('details', { hasText: question })).toContainText(answer);
    await expect(page.getByText(answer)).toBeVisible();
  }
});

test('a page opened from the landing page starts at its top with its heading focused', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('link', { name: 'See four recorded AI runs' }).click();
  await expect(page).toHaveURL(/#\/runs$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
