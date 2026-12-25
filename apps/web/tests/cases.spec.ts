import { expect, test } from './fixtures';

const QUESTIONS = [
  'What is holding up WO-1042?',
  'What must a delivery follow-up include?',
  'Where should the spare seal kits for WO-1048 be stored?',
  'When will the valve actuator for WO-1044 arrive?',
];

test('all four cases open from the landing page and the work orders page', async ({ page }) => {
  for (const start of ['/', '/#/orders']) {
    for (const question of QUESTIONS) {
      await page.goto(start);
      await page.getByRole('link', { name: question, exact: true }).click();
      await expect(page.getByRole('heading', { name: question })).toBeVisible();
    }
  }
});

test('delivery-1042 leads to the work order and asks for the tag', async ({ page }) => {
  await page.goto('/#/cases/delivery-1042');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('WO-1042 Replace pump seal');
  await expect(page.getByText('Status: Needs your input')).toBeVisible();
});

test('revision-rc07 answers from revision 3 and says why revision 2 is not used', async ({ page }) => {
  await page.goto('/#/cases/revision-rc07');
  await expect(page.getByText('Status: Answered')).toBeVisible();
  const reading = (n: number) => page.locator('.reading').filter({ has: page.getByRole('heading', { name: `Revision ${n}:` }) });
  await expect(reading(3).getByRole('heading')).toHaveText('Revision 3: in use');
  await expect(reading(3).locator('mark')).toHaveText(
    'A delivery follow-up must include the purchase order number and equipment tag.',
  );
  await expect(reading(2).getByRole('heading')).toHaveText('Revision 2: not used');
  await expect(reading(2).locator('mark')).toHaveText('A delivery follow-up must include the purchase order number.');
  await expect(reading(2)).toContainText('revision 3 has replaced it');

  await reading(2).getByRole('button').click();
  const evidence = page.getByRole('region', { name: 'Evidence', exact: true });
  await expect(evidence).toContainText('Superseded, was in effect from September 1, 2026.');
  await expect(evidence).toContainText('Revision 3 is the one in use.');
});

test('conflict-1048 shows both instructions and leaves the choice to a person', async ({ page }) => {
  await page.goto('/#/cases/conflict-1048');
  await expect(page.getByText('Status: Conflict')).toBeVisible();
  await expect(page.locator('.reading h3')).toHaveText(['Revision 1: in effect', 'Revision 2: in effect']);
  await expect(page.locator('.reading mark')).toHaveText([
    'Keep spare seal kits in the tool crib.',
    'Keep spare seal kits in the Zone B cabinet.',
  ]);
  await expect(page.getByRole('heading', { name: 'A person needs to decide' })).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText(/not used|the one in use/);
  await expect(page.getByRole('region', { name: 'Evidence', exact: true })).toContainText('Revision 2 is also in effect.');
});

test('no-date-1044 says what is known and gives no arrival date', async ({ page }) => {
  await page.goto('/#/cases/no-date-1044');
  await expect(page.getByText('Status: Not enough evidence')).toBeVisible();
  const answer = page.locator('.answer');
  await expect(answer.getByRole('heading', { name: 'What is known' })).toBeVisible();
  await expect(answer).toContainText('it has no expected delivery date and no receipt');
  await expect(answer).toContainText('“Valve actuator was not on the Monday truck. No new date given.”');
  await expect(answer.getByRole('heading', { name: 'What no record says' })).toBeVisible();
  await expect(answer).toContainText('No record gives a date.');
  await expect(
    page.getByRole('region', { name: 'Evidence', exact: true }).getByRole('row', { name: /PO-319 Valve actuator May 19 blank blank/ }),
  ).toBeVisible();
});
