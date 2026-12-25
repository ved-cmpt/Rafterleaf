import { expect, test } from './fixtures';

test('WO-1042 from question to approved follow-up, with one return', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('main').getByRole('link', { name: 'Try the demo' }).click();
  await page.getByRole('link', { name: /What is holding up WO-1042/ }).click();
  await expect(page.getByText('Guided demo · Sample responses')).toBeVisible();

  // The answer and its evidence
  await expect(page.getByText('WO-1042 is waiting for the seal kit.')).toBeVisible();
  await expect(
    page.getByText('PO-318 shows May 21 as the expected delivery date, four days after the May 17 requirement. No receipt is recorded.'),
  ).toBeVisible();
  const evidence = page.getByRole('region', { name: 'Evidence', exact: true });
  await page.getByRole('button', { name: 'Open source: PO-318, Deliveries row 8' }).click();
  await expect(evidence.getByRole('row', { name: /8 \(cited row\) PO-318 Pump seal kit May 17 May 21 blank/ })).toBeVisible();
  const clause = page.getByRole('button', { name: 'Open source: RC-07 revision 3, page 2, clause 4' });
  await clause.click();
  await expect(evidence.getByRole('heading', { name: 'RC-07 revision 3, page 2, clause 4' })).toBeFocused();
  await expect(evidence.locator('mark')).toHaveText(
    'A delivery follow-up must include the purchase order number and equipment tag.',
  );
  await expect(evidence.getByText('Revision 2 was not used.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(clause).toBeFocused();

  // The missing tag is never guessed
  await page.getByRole('button', { name: 'Draft a follow-up' }).click();
  const submit = page.getByRole('button', { name: 'Submit version 1 for review' });
  await expect(submit).toBeDisabled();
  await expect(page.getByText('To submit, add: equipment tag.')).toBeVisible();
  await expect(page.getByRole('radio', { name: /P-20/ })).toHaveCount(2);
  for (const radio of await page.getByRole('radio', { name: /P-20/ }).all()) await expect(radio).not.toBeChecked();
  await expect(page.getByRole('button', { name: 'Confirm tag' })).toBeDisabled();
  await page.getByRole('radio', { name: /P-204/ }).check();
  await page.getByRole('button', { name: 'Confirm P-204' }).click();
  await submit.click();
  await expect(page.getByRole('heading', { name: 'Version 1 is waiting for Jo' })).toBeFocused();

  // The author cannot decide
  await page.getByRole('link', { name: /^Review/ }).click();
  await expect(page.getByText('Alex wrote this follow-up, so Alex cannot decide on it.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Switch to Jo' }).click();

  // Returning needs a reason
  await page.getByRole('button', { name: 'Return with a reason' }).click();
  await page.getByRole('button', { name: 'Return version 1' }).click();
  await expect(page.getByRole('alert')).toContainText('Give a reason');
  await page.getByLabel('What should Alex change?').fill('Ask which carrier has the kit.');
  await page.getByRole('button', { name: 'Return version 1' }).click();
  await page.getByRole('link', { name: 'Switch to Alex and revise' }).click();
  await expect(page.getByText('Ask which carrier has the kit.')).toBeVisible();

  // Version 2
  await page.getByRole('button', { name: 'Prepare version 2' }).click();
  await page.getByLabel('Request to receiving').fill('Confirm the May 21 delivery of PO-318 and name the carrier.');
  await page.getByRole('button', { name: 'Submit version 2 for review' }).click();
  await page.getByRole('button', { name: 'Switch to Jo and review' }).click();
  await expect(page.getByRole('heading', { name: 'Changes since version 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await page.getByRole('button', { name: 'Approve version 2' }).click();
  await expect(page.getByText('FU-1042')).toBeVisible();

  // History, then reset
  await page.getByRole('link', { name: 'See the history' }).click();
  const events = page.getByRole('main').getByRole('listitem');
  await expect(events).toHaveCount(8);
  await expect(events.nth(4)).toContainText('Jo returned version 1');
  await expect(events.nth(7)).toContainText('Jo approved version 2');
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await expect(page.getByRole('main').getByText('Demo reset. All changes were cleared.')).toBeVisible();
  await page.getByRole('link', { name: 'History' }).click();
  await expect(events).toHaveCount(1);
});
