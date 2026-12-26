import { expect, press, test } from './fixtures';
import { checks, menuLink, startWorkspace, submitLive } from './review-flow';

test('a source record that changes during review blocks the approval', async ({ page, api }) => {
  const move = (expected: string) => page.request.post(`${api}/test/expected-date`, { data: { po_number: 'PO-317', expected } });
  // WO-1046 is on time, so it is made late first.
  await move('2027-05-22');
  await startWorkspace(page);
  await submitLive(page, 'WO-1046');
  await menuLink(page, /^Review/).click();
  await press(page, 'Continue as Jo');
  await expect(checks(page).nth(1)).toContainText('Equipment tag matches the work order');
  await press(page, 'Approve');
  await move('2027-05-26');
  await press(page, 'Approve version 1');
  await expect(page.getByRole('alert')).toContainText('A source record changed after this was submitted.');
  await expect(page.getByRole('row', { name: 'Delivery expected May 22 May 26' })).toBeVisible();
  await expect(checks(page).nth(2)).toContainText('Failed: Source records changed after version 1');
  await expect(page.getByText('FU-1046')).toHaveCount(0);
  await move('2027-05-20');
});
