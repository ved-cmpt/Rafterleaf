import { expect, test } from './fixtures';

// On a phone, sources open as a sheet and the menus sit elsewhere. The story is the same.
for (const [device, width] of [['desktop', 1440], ['phone', 390]] as const) {
  test(`WO-1042 from question to approved follow-up, with one return, on a ${device}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await page.goto('/');
    await page.getByRole('link', { name: 'Try the demo' }).first().click();
    await expect(page).toHaveURL(/overview$/);
    await page.getByRole('main').getByRole('link', { name: /Pump seal kit is expected 4 days late/ }).click();
    await expect(page.getByText(/sample responses/i).locator('visible=true')).toHaveCount(1);

    // The answer and its evidence
    await expect(page.getByRole('heading', { name: 'The pump seal kit is expected four days late, and the equipment tag is missing.' })).toBeVisible();
    await expect(page.getByText('Expected May 21, needed May 17')).toBeVisible();
    await expect(page.getByText('Nothing received yet')).toBeVisible();
    const evidence = page.getByRole('region', { name: 'Source record' });
    await page.getByRole('button', { name: 'Open source: PO-318, Deliveries row 8' }).click();
    await expect(evidence.getByRole('row', { name: /8 \(cited row\) 318 Pump seal kit May 17 May 21 blank/ })).toBeVisible();
    if (device === 'phone') await evidence.getByRole('button', { name: 'Close source' }).click();
    const clause = page.getByRole('button', { name: 'Open source: RC-07 rev 3, page 2, clause 4' });
    await clause.click();
    await expect(evidence.getByRole('heading', { name: 'Receiving procedure' })).toBeFocused();
    await expect(evidence.getByText('RC-07 revision 3, page 2, clause 4')).toBeVisible();
    await expect(evidence.locator('mark')).toHaveText(
      'A delivery follow-up must include the purchase order number and equipment tag.',
    );
    await expect(evidence.getByText('Revision 2 is not used')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(clause).toBeFocused();

    // The missing tag is never guessed
    await expect(page.getByRole('button', { name: 'Submit for approval' })).toHaveCount(0);
    await expect(page.getByRole('radio', { name: /P-20/ })).toHaveCount(2);
    for (const radio of await page.getByRole('radio', { name: /P-20/ }).all()) await expect(radio).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Confirm tag' })).toBeDisabled();
    await page.getByRole('radio', { name: /P-204/ }).check();
    await page.getByRole('button', { name: 'Confirm P-204' }).click();
    // Status, headline and facts agree once the tag is confirmed.
    await expect(page.getByRole('heading', { name: 'The pump seal kit is expected four days late. Equipment tag P-204 is confirmed.' })).toBeVisible();
    await expect(page.locator('.answer-head .chip')).toHaveText('Answered');
    await expect(page.getByRole('main')).not.toContainText(/Missing|tag is missing/);
    await page.getByRole('button', { name: 'Submit for approval' }).click();
    await expect(page.getByRole('heading', { name: 'Waiting for Jo' })).toBeFocused();

    // The author cannot decide
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Review/ }).click();
    await expect(page.getByText(/Alex wrote this.*cannot decide/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Continue as Jo' }).click();

    // Returning needs a reason
    await page.getByRole('button', { name: 'Send back', exact: true }).click();
    await page.getByRole('button', { name: 'Send version 1 back' }).click();
    await expect(page.getByRole('alert')).toContainText('Give a reason');
    await page.getByLabel('What should Alex change?').fill('Ask which carrier has the kit.');
    await page.getByRole('button', { name: 'Send version 1 back' }).click();
    await page.getByRole('link', { name: 'Continue as Alex and revise' }).click();
    await expect(page.getByText('Ask which carrier has the kit.')).toBeVisible();

    // Version 2
    await page.getByRole('button', { name: 'Prepare version 2' }).click();
    await page.getByLabel('Request to receiving').fill('Confirm the May 21 delivery of PO-318 and name the carrier.');
    await page.getByRole('button', { name: 'Submit for approval' }).click();
    await page.getByRole('button', { name: 'Continue as Jo' }).click();
    await expect(page.getByRole('heading', { name: 'Changes since version 1' })).toBeVisible();
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await page.getByRole('button', { name: 'Approve version 2' }).click();
    await expect(page.getByText(/FU-1042/).first()).toBeVisible();

    // History, then reset
    await page.getByRole('link', { name: 'See the history' }).click();
    const events = page.getByRole('main').getByRole('listitem');
    await expect(events).toHaveCount(8);
    await expect(events.nth(4)).toContainText('Jo returned version 1');
    await expect(events.nth(7)).toContainText('Jo approved version 2');
    await page.getByRole('button', { name: /Switch person/ }).click();
    await page.getByRole('button', { name: 'Reset demo' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Demo reset. All changes were cleared.' })).toHaveCount(1);
    await expect(page).toHaveURL(/overview$/);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'History' }).click();
    await expect(events).toHaveCount(1);
  });
}
