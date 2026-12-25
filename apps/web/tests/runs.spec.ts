import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';

const RUNS = ['delivery-1042', 'revision-rc07', 'conflict-1048', 'no-date-1044'];
const file = (path: string) => JSON.parse(readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8'));

test('the AI runs page lists the four recordings and says they are not live', async ({ page }) => {
  await page.goto('/#/orders');
  await page.getByRole('link', { name: 'AI runs' }).click();
  await expect(page.getByText('Recorded runs. They were made earlier on GitHub, not live.')).toBeVisible();
  await expect(page.getByText('Guided demo · Sample responses')).toHaveCount(0);
  const rows = page.getByRole('table', { name: 'Recorded runs' }).locator('tbody tr');
  await expect(rows).toHaveCount(4);
  for (const [i, id] of RUNS.entries()) {
    const run = file(`data/runs/${id}.json`);
    await expect(rows.nth(i)).toContainText(run.question);
    await expect(rows.nth(i)).toContainText(`${run.model.name}, ${run.promptVersion}`);
  }
});

for (const id of RUNS) {
  test(`run ${id} is shown as saved, and each source opens`, async ({ page }) => {
    const run = file(`data/runs/${id}.json`);
    await page.goto(`/#/runs/${id}`);
    await expect(page.getByText('Recorded run.', { exact: true })).toBeVisible();
    await expect(page.locator('.claims li > p:first-child')).toHaveText(run.claims.map((c: { text: string }) => c.text));
    await expect(page.locator('.next')).toContainText(run.followUpQuestion ?? 'It asked nothing.');

    const steps = page.getByRole('table', { name: 'Steps of this run' }).locator('tbody tr');
    await expect(steps).toHaveCount(run.steps.length);
    for (const [i, step] of run.steps.entries()) {
      await expect(steps.nth(i)).toContainText(step.name);
      await expect(steps.nth(i)).toContainText(`${step.ms.toLocaleString('en-CA')} ms`);
    }
    await expect(page.getByRole('link', { name: 'Public GitHub run' })).toHaveAttribute('href', run.workflowRunUrl);
    await expect(page.getByText(run.model.digest)).toBeVisible();

    const evidence = page.getByRole('region', { name: 'Evidence', exact: true });
    for (const cite of await page.locator('.claims .cite').all()) {
      const name = (await cite.textContent()) ?? '';
      await cite.click();
      await expect(evidence.getByRole('heading', { name })).toBeFocused();
      await expect(evidence.locator('.cited, mark')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(cite).toBeFocused();
    }
  });
}

test('the failed check and the repair are shown', async ({ page }) => {
  await page.goto('/#/runs/revision-rc07');
  await expect(page.getByText('The first answer failed the check.')).toBeVisible();
  const steps = page.getByRole('table', { name: 'Steps of this run' }).locator('tbody tr');
  await expect(steps.nth(5)).toContainText('Failed');
  await expect(steps.nth(6)).toContainText('second try');
  await expect(steps.nth(7)).toContainText('OK');
});

test('each guided case links to its recorded run and back', async ({ page }) => {
  for (const id of RUNS) {
    await page.goto(`/#/cases/${id}`);
    await page.getByRole('link', { name: 'see the recorded run' }).click();
    await expect(page).toHaveURL(new RegExp(`#/runs/${id}$`));
    await page.getByRole('link', { name: 'guided case in the built-in demo' }).click();
    await expect(page).toHaveURL(id === 'delivery-1042' ? /#\/orders\/WO-1042$/ : new RegExp(`#/cases/${id}$`));
  }
});

test('the prompt comparison shows both halves from the result files', async ({ page }) => {
  await page.goto('/#/runs');
  for (const [name, path] of [['Development cases', 'development'], ['Held-back cases', 'holdout']] as const) {
    const { summary } = file(`agents/evaluation/results/${path}.json`);
    const row = page.getByRole('table', { name }).getByRole('row', { name: /^Cases with the right status/ });
    await expect(row.getByRole('cell')).toHaveText(['v1', 'v2'].map((v) => `${summary[v].statusCorrect} of ${summary[v].cases}`));
  }
  await expect(page.getByText('Version 1, the shorter prompt, was kept.')).toBeVisible();
});

test('the landing page shows a recorded answer word for word', async ({ page }) => {
  await page.goto('/');
  const shown = page.getByRole('figure');
  await expect(shown).toContainText('Recorded run');
  for (const claim of file('data/runs/revision-rc07.json').claims) await expect(shown).toContainText(claim.text);
  await expect(page.getByText('No AI model is called')).toHaveCount(0);
});
