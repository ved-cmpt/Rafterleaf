import { expect, fits, submitFollowUp, test } from './fixtures';
import { openOrder, press, tabAndPress } from './steps';

const CASES = {
  'revision-rc07': 'What must a delivery follow-up include?',
  'conflict-1048': 'Where should the spare seal kits for WO-1048 be stored?',
  'no-date-1044': 'When will the valve actuator for WO-1044 arrive?',
};
const DELIVERY = 'What is holding up WO-1042?';

test('every guided question leads to the other three', async ({ page }) => {
  for (const [id, question] of Object.entries(CASES)) {
    for (const other of [DELIVERY, ...Object.values(CASES)].filter((q) => q !== question)) {
      await page.goto(`/#/cases/${id}`);
      await expect(page.locator('.answer .asked')).toContainText(question);
      await page.getByRole('link', { name: other }).click();
      await expect(page.locator('.answer .asked')).toContainText(other);
      await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    }
  }
});

test('the other questions show the result they have now', async ({ page }) => {
  await page.goto('/#/cases/revision-rc07');
  const delivery = page.getByRole('link', { name: DELIVERY });
  await expect(delivery).toContainText('Needs input');
  await expect(page.getByRole('link', { name: CASES['conflict-1048'] })).toContainText('Conflict');
  await expect(page.getByRole('link', { name: CASES['no-date-1044'] })).toContainText('Not enough evidence');
  await submitFollowUp(page);
  await page.goto('/#/cases/revision-rc07');
  await expect(delivery).toContainText('Answered');
  await expect(page.locator('.order-next')).toContainText('a person confirmed P-204');
});

test('delivery-1042 leads to the work order and asks for the tag', async ({ page }) => {
  await page.goto('/#/cases/delivery-1042');
  await expect(page).toHaveURL(/#\/orders\/WO-1042$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Replace pump seal');
  await expect(page.locator('.answer')).toContainText('Status: Needs input');
});

test('revision-rc07 answers from revision 3 and says why revision 2 is not used', async ({ page }) => {
  await page.goto('/#/cases/revision-rc07');
  const answer = page.locator('.answer');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(CASES['revision-rc07']);
  await expect(answer).toContainText('Status: Answered');
  await expect(answer.getByRole('heading')).toHaveText('The purchase order number and equipment tag.');
  const rows = answer.locator('.rows > li');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Revision 3 is in use since May 1');
  await expect(rows.nth(0)).toContainText('“A delivery follow-up must include the purchase order number and equipment tag.”');
  await expect(rows.nth(1)).toContainText('Revision 2 is not used, replaced on May 1');
  await expect(rows.nth(1)).toContainText('“A delivery follow-up must include the purchase order number.”');

  await rows.nth(1).getByRole('button').click();
  const source = page.getByRole('region', { name: 'Source record' });
  await expect(source).toContainText('Not used. Revision 3 replaced it on May 1, 2027');
  await expect(source).toContainText('Revision 3 is the one in use');
  await expect(page.getByRole('link', { name: 'See the AI answer' })).toHaveAttribute('href', '#/runs/revision-rc07');
  await page.getByRole('link', { name: 'Open WO-1042' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Replace pump seal');
});

test('conflict-1048 shows both instructions and leaves the choice to a person', async ({ page }) => {
  await page.goto('/#/cases/conflict-1048');
  const answer = page.locator('.answer');
  await expect(answer).toContainText('Status: Conflict');
  await expect(answer).toContainText('Revision 1: “Keep spare seal kits in the tool crib.”');
  await expect(answer).toContainText('Revision 2: “Keep spare seal kits in the Zone B cabinet.”');
  await expect(answer.getByText('Approved, in effect since May 10')).toHaveCount(2);
  await expect(page.getByRole('heading', { name: 'A person needs to decide' })).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText(/not used|the one in use/);
  await expect(page.getByRole('region', { name: 'Source record' })).toContainText('Revision 2 is also in effect');
});

test('no-date-1044 says what is known and gives no arrival date', async ({ page }) => {
  await page.goto('/#/cases/no-date-1044');
  const answer = page.locator('.answer');
  await expect(answer).toContainText('Status: Not enough evidence');
  await expect(answer).toContainText('Needed May 19, no expected date');
  await expect(answer).toContainText('Nothing received yet');
  await expect(answer).toContainText('“Valve actuator was not on the Monday truck.”');
  await expect(answer).toContainText('“No new date given.”');
  await answer.getByText('What the records do not say (2)').click();
  await expect(answer).toContainText('No record gives a date.');
  await expect(answer).toContainText('the gap is unknown, not zero');
  await expect(page.getByRole('region', { name: 'Source record' }).getByRole('row', { name: /319 Valve actuator May 19 blank blank/ })).toBeVisible();
});

test('a case shows the same answer as its work order, and its follow-up works there', async ({ page }) => {
  for (const [id, order] of [['conflict-1048', 'WO-1048'], ['no-date-1044', 'WO-1044']] as const) {
    await openOrder(page, order);
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText(order);
    const said = await page.locator('.answer').innerText();
    await page.goto(`/#/cases/${id}`);
    await expect(page.getByRole('heading', { name: 'Other questions' })).toBeVisible();
    expect(await page.locator('.answer').innerText()).toBe(said);
  }
  await press(page, 'Write the request');
  await press(page, 'Submit for approval');
  await expect(page.getByRole('heading', { name: 'Waiting for Jo' })).toBeFocused();
});

test('an unknown case shows the not-found page', async ({ page }) => {
  await page.goto('/#/cases/nothing');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
});

test('the cases work with the keyboard alone', async ({ page }) => {
  await page.goto('/#/cases/revision-rc07');
  const old = page.getByRole('button', { name: 'Open source: RC-07 rev 2, page 2, clause 4' });
  await tabAndPress(page, old);
  await expect(page.getByRole('region', { name: 'Source record' }).getByRole('heading')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(old).toBeFocused();
  await tabAndPress(page, page.getByRole('link', { name: CASES['conflict-1048'] }));
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Store spare seal kits');
});

for (const id of Object.keys(CASES)) {
  test(`case ${id}: fits every width and has no accessibility violations`, async ({ page }) => {
    await page.goto(`/#/cases/${id}`);
    await fits(page);
  });
}

test('case revision-rc07 with the old clause open fits every width', async ({ page }) => {
  await page.goto('/#/cases/revision-rc07');
  await press(page, 'Open source: RC-07 rev 2, page 2, clause 4');
  await fits(page);
});
