import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, fits, test } from './fixtures';

const RUNS = ['delivery-1042', 'revision-rc07', 'conflict-1048', 'no-date-1044'];
const file = (path: string) => JSON.parse(readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8'));
const STATUS: Record<string, string> = {
  answered: 'Answered',
  needs_input: 'Needs input',
  conflict: 'Conflict',
  insufficient_evidence: 'Not enough evidence',
};

const questions = (page: Page) => page.getByRole('navigation', { name: 'Recorded questions' }).getByRole('link');
const toggle = (page: Page, name: string) => page.locator('summary', { hasText: name }).click();
const steps = (page: Page) => page.getByRole('table', { name: 'Steps of this run' }).locator('tbody tr');

test('the AI runs page lists the four recordings, opens the first and says they are not live', async ({ page }) => {
  await page.goto('/#/overview');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'AI runs' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('AI runs');
  await expect(page.getByText('recorded earlier on GitHub. They are not live, and no model runs here.')).toBeVisible();
  await expect(page.getByText('Sample responses')).toHaveCount(0);
  await expect(questions(page)).toHaveCount(4);
  for (const [i, id] of RUNS.entries()) {
    const run = file(`data/runs/${id}.json`);
    await expect(questions(page).nth(i)).toContainText(run.question);
    await expect(questions(page).nth(i)).toContainText(STATUS[run.status] ?? '?');
  }
  await expect(questions(page).first()).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('heading', { name: file('data/runs/delivery-1042.json').question })).toBeVisible();
});

for (const id of RUNS) {
  test(`run ${id} is shown as saved, and each source opens`, async ({ page }) => {
    const run = file(`data/runs/${id}.json`);
    await page.goto(`/#/runs/${id}`);
    await expect(page).toHaveTitle(`${run.question} · Rafterleaf`);
    await expect(page.locator('.runs-list [aria-current]')).toContainText(run.question);
    const answer = page.getByRole('region', { name: 'Recorded answer' });
    await expect(answer).toContainText(`Recorded answer, ${run.model.name}`);
    await expect(answer.locator('.answer-head')).toContainText(`Status: ${STATUS[run.status]}`);
    await expect(answer.locator('.runs-claims p')).toHaveText(run.claims.map((c: { text: string }) => c.text));
    await expect(answer.locator('.runs-asked')).toContainText(run.followUpQuestion ?? 'It asked nothing');
    await expect(answer.locator('.runs-asked')).toContainText(
      run.missingFields.length === 0 ? 'Found nothing missing' : `Found missing: ${run.missingFields.join(', ').replaceAll('_', ' ')}`,
    );
    await expect(answer).toContainText(`Version ${run.promptVersion.slice(1)}`);
    await expect(answer).toContainText('December 25, 2026');
    await expect(page.getByRole('link', { name: 'Public GitHub run' })).toHaveAttribute('href', run.workflowRunUrl);

    await toggle(page, 'Exact model and saved file');
    for (const exact of [run.model.digest, run.embeddingModel.name, run.embeddingModel.digest, run.runId]) {
      await expect(answer.locator('.toggle').getByText(exact).first()).toBeVisible();
    }
    await expect(page.getByRole('link', { name: `data/runs/${id}.json` })).toBeVisible();

    await expect(page.locator('.runs-steps li')).toHaveCount(run.steps.length);
    await expect(steps(page).first()).toBeHidden();
    await toggle(page, 'Exact step log');
    await expect(steps(page)).toHaveCount(run.steps.length);
    for (const [i, step] of run.steps.entries()) {
      await expect(steps(page).nth(i)).toContainText(step.name);
      await expect(steps(page).nth(i)).toContainText(`${step.ms.toLocaleString('en-CA')} ms`);
      await expect(steps(page).nth(i).locator('.cite')).toHaveCount(step.sources.length);
    }

    const panel = page.getByRole('region', { name: 'Source record' });
    await expect(panel).toBeHidden();
    for (const cite of await page.locator('.runs .cite').all()) {
      const name = (await cite.textContent()) ?? '';
      await cite.click();
      await expect(panel.getByRole('button', { name, pressed: true })).toBeVisible();
      await expect(panel.getByRole('heading')).toBeFocused();
      await expect(panel.locator('.cited, mark')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
      await expect(cite).toBeFocused();
    }
  });
}

test('the failed check and the repair are shown', async ({ page }) => {
  await page.goto('/#/runs/revision-rc07');
  await expect(page.getByText('The first draft failed the check.')).toBeVisible();
  const shown = page.locator('.runs-steps li');
  await expect(shown.nth(5)).toContainText('Checker rejected the draft');
  await expect(shown.nth(6)).toContainText('Write the answer again');
  await toggle(page, 'Exact step log');
  await expect(steps(page).nth(5)).toContainText('Failed');
  await expect(steps(page).nth(6)).toContainText('second try');
  await expect(steps(page).nth(7)).toContainText('OK');

  await page.goto('/#/runs/delivery-1042');
  await expect(page.getByText('How the agent got there')).toBeVisible();
  await expect(page.getByText('The first draft failed the check.')).toHaveCount(0);
});

test('each run leads to its guided case', async ({ page }) => {
  for (const id of RUNS) {
    await page.goto(`/#/runs/${id}`);
    await page.getByRole('link', { name: 'Guided case in the built-in demo' }).click();
    await expect(page).toHaveURL(id === 'delivery-1042' ? /#\/orders\/WO-1042$/ : new RegExp(`#/cases/${id}$`));
  }
});

test('picking a question moves focus to its answer, on a wide screen and on a phone', async ({ page }) => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/#/overview');
    await page.goto('/#/runs');
    for (const id of ['conflict-1048', 'revision-rc07']) {
      const { question } = file(`data/runs/${id}.json`);
      await page.getByRole('link', { name: new RegExp(`^${question.replace('?', '\\?')}`) }).press('Enter');
      await expect(page).toHaveURL(new RegExp(`#/runs/${id}$`));
      const heading = page.getByRole('heading', { name: question });
      await expect(heading).toBeFocused();
      await expect(heading).toBeInViewport({ ratio: 1 });
    }
  }
});

test('an unknown run shows the not-found page', async ({ page }) => {
  await page.goto('/#/runs/something-else');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
});

test('the runs say who decides what', async ({ page }) => {
  await page.goto('/#/runs');
  for (const who of ['Python code', 'The model', 'The checker', 'A person']) await expect(page.getByText(who, { exact: true })).toBeVisible();
  await expect(page.getByText('It cannot change a record or approve anything.')).toBeVisible();
});

test('the prompt comparison shows both halves from the result files', async ({ page }) => {
  await page.goto('/#/runs');
  await expect(page.getByText('Version 1, the shorter prompt, was kept.')).toBeVisible();
  const { summary: held } = file('agents/evaluation/results/holdout.json');
  await expect(page.getByText(`it got ${held.v1.statusCorrect} of ${held.v1.cases} statuses right, and version 2 got ${held.v2.statusCorrect} of ${held.v2.cases}`)).toBeVisible();
  await toggle(page, 'All the scores');
  for (const [name, path] of [['Development cases', 'development'], ['Held-back cases', 'holdout']] as const) {
    const { summary, workflowRunUrl } = file(`agents/evaluation/results/${path}.json`);
    const row = page.getByRole('table', { name }).getByRole('row', { name: /^Cases with the right status/ });
    await expect(row.getByRole('cell')).toHaveText(['v1', 'v2'].map((v) => `${summary[v].statusCorrect} of ${summary[v].cases}`));
    await expect(page.getByRole('link', { name: `GitHub run for the ${name.toLowerCase()}` })).toHaveAttribute('href', workflowRunUrl);
  }
  await toggle(page, 'How they were compared');
  await expect(page.getByText('not that version 1 is better in general')).toBeVisible();
});

const openAll = async (page: Page) => {
  for (const summary of await page.locator('main summary').all()) await summary.click();
};
const VIEWS: Record<string, (page: Page) => Promise<unknown>> = {
  'AI runs': (page) => page.goto('/#/runs'),
  ...Object.fromEntries(RUNS.map((id) => [`AI run ${id}, everything open`, async (page: Page) => {
    await page.goto(`/#/runs/${id}`);
    await openAll(page);
  }])),
  'AI run with a source open': async (page) => {
    await page.goto('/#/runs/delivery-1042');
    await page.locator('.runs-claims .cite').first().click();
  },
};
for (const [name, open] of Object.entries(VIEWS)) {
  test(`${name}: fits every width and has no accessibility violations`, async ({ page }) => {
    await open(page);
    await fits(page);
  });
}
