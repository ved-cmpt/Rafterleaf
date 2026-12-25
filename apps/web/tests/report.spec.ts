import { readFile } from 'node:fs/promises';
import { expect, openReview, submitFollowUp, test } from './fixtures';

test('every count opens exactly that many matching records', async ({ page }) => {
  await page.goto('/#/report');
  await expect(page.getByText('May 17 to May 23, 2027')).toBeVisible();
  const expected = { Received: ['WO-1043'], 'Forecast late': ['WO-1042'], 'No expected date': ['WO-1044'], 'Waiting for review': ['WO-1045', 'WO-1048'] };
  for (const [group, orders] of Object.entries(expected)) {
    await page.getByRole('link', { name: `${group}: ${orders.length}. Show the records` }).click();
    await expect(page.getByRole('heading', { name: `Records: ${group.toLowerCase()}` })).toBeFocused();
    await expect(page.locator('.orders tbody th a')).toHaveText(orders);
  }
  await page.getByRole('link', { name: 'Show all groups' }).click();
  await expect(page.locator('.orders tbody tr')).toHaveCount(5);
});

test('a submitted follow-up joins the review count', async ({ page }) => {
  await submitFollowUp(page);
  await page.getByRole('link', { name: 'Report', exact: true }).click();
  await page.getByRole('link', { name: 'Waiting for review: 3. Show the records' }).click();
  await expect(page.getByText('Follow-up version 1 is waiting for a decision')).toBeVisible();
});

test('the CSV holds the records on screen', async ({ page }) => {
  const save = async (name: string) => {
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name }).click();
    const file = await waiting;
    expect(file.suggestedFilename()).toBe('cedar-yard-week-2027-05-17.csv');
    return (await readFile(await file.path(), 'utf8')).replace('\uFEFF', '').trimEnd().split('\r\n');
  };
  await page.goto('/#/report');
  const all = await save('Download all records as CSV');
  expect(all).toHaveLength(6);
  expect(all.join('\n')).toContain('"PO-318@v1:Deliveries:8"');
  await page.goto('/#/report/late');
  expect(await save('Download these records as CSV')).toHaveLength(2);
});

test('the report shows the simulated date change and says so', async ({ page }) => {
  await openReview(page);
  await page.getByRole('button', { name: /^Simulate: move PO-318/ }).click();
  await page.getByRole('link', { name: 'Report', exact: true }).click();
  await expect(page.getByText('This report includes the simulated PO-318 date change.')).toBeVisible();
  await expect(page.getByRole('row', { name: /WO-1042 .*May 26.*nine days late/ })).toBeVisible();
});

test('the printed report leaves out the controls and keeps the demo label', async ({ page }) => {
  await page.goto('/#/report');
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: 'Print' })).toBeHidden();
  await expect(page.getByRole('banner')).toBeHidden();
  await expect(page.getByText('Guided demo · Sample responses')).toBeVisible();
  await expect(page.locator('.orders tbody tr')).toHaveCount(5);
});
