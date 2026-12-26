import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { approveVersion1, expect, fits, openReview, submitFollowUp, test } from './fixtures';

interface Seed {
  today: string;
  orders: { id: string; title: string; status: string; poNumber: string | null; documentId: string | null; planned: string }[];
  deliveries: { poNumber: string; item: string; required: string; expected: string | null; received: string | null }[];
  documents: { documentId: string; approval: string; effective: string | null }[];
}

/* The expected numbers are counted here from the records alone, without the site's own code. */
const SEED = JSON.parse(readFileSync(new URL('../../../data/seed.json', import.meta.url), 'utf8')) as Seed;
const DAY = 86_400_000;
const monday = new Date(Date.parse(SEED.today) - ((new Date(SEED.today).getUTCDay() + 6) % 7) * DAY);
const [from, to] = [0, 6].map((n) => new Date(monday.getTime() + n * DAY).toISOString().slice(0, 10)) as [string, string];
const inWeek = (date: string | null) => date !== null && date >= from && date <= to;

/** `moved` is the date that the simulation gives PO-318, and `waiting` the orders with a follow-up to decide. */
function expected({ moved, waiting = [] }: { moved?: string; waiting?: string[] } = {}) {
  const placed = SEED.orders.map((order) => {
    const found = SEED.deliveries.find((d) => d.poNumber === order.poNumber);
    return { order, delivery: found && (moved && found.poNumber === 'PO-318' ? { ...found, expected: moved } : found) };
  });
  const ids = (list: typeof placed) => list.map((p) => p.order.id);
  const late = placed.filter(({ delivery: d }) => d && !d.received && d.expected && d.expected > d.required);
  const noDate = placed.filter(({ delivery: d }) => d && !d.received && !d.expected);
  const documents = placed.filter(({ order }) => order.status === 'needs_review');
  const approved = (id: string | null) => SEED.documents.filter((d) => d.documentId === id && d.approval === 'approved').length;
  const conflicts = documents.filter(({ order }) => approved(order.documentId) > 1);
  return {
    groups: {
      late: ids(late.filter(({ delivery: d }) => d && (inWeek(d.required) || inWeek(d.expected)))),
      no_date: ids(noDate.filter(({ delivery: d }) => d && inWeek(d.required))),
      review: SEED.orders.flatMap(({ id, status, planned }) => [
        ...(status === 'needs_review' && inWeek(planned) ? [id] : []),
        ...(waiting.includes(id) ? [id] : []),
      ]),
      received: ids(placed.filter(({ delivery: d }) => d && inWeek(d.received))),
    },
    attention: [...ids(late), ...ids(conflicts), ...ids(noDate), ...ids(documents.filter((d) => !conflicts.includes(d)))],
    withDelivery: placed.flatMap(({ order, delivery }) => (delivery ? [order.id] : [])),
  };
}
type Expected = ReturnType<typeof expected>;

const orderId = 'WO-1042';
const TILES: [keyof Expected['groups'], string][] = [['late', 'Expected late'], ['no_date', 'No date'], ['review', 'Needs review'], ['received', 'Received this week']];
const counts = (page: Page) => page.getByRole('list', { name: 'Counts for this week' });
const start = (page: Page) => page.getByRole('region', { name: 'Start here' }).getByRole('listitem');
const toOverview = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Overview' }).click();

async function agrees(page: Page, { groups, attention }: Expected) {
  for (const [group, label] of TILES) {
    await expect(counts(page).getByRole('link', { name: new RegExp(`^${groups[group].length} ${label}`) })).toBeVisible();
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${attention.length} work orders need attention`);
  await expect(start(page)).toHaveCount(attention.length);
  for (const [i, id] of attention.entries()) await expect(start(page).nth(i)).toContainText(id);
}

test('every count matches the records, and opens exactly those records', async ({ page }) => {
  const { groups, ...rest } = expected();
  await page.goto('/#/overview');
  await agrees(page, { groups, ...rest });
  for (const [group, label] of TILES) {
    await page.goto('/#/overview');
    await counts(page).getByRole('link', { name: new RegExp(label) }).click();
    await expect(page).toHaveURL(new RegExp(`#/report/${group}$`));
    await expect(page.locator('.deliveries-rows > li')).toHaveCount(groups[group].length);
    for (const [i, id] of groups[group].entries()) await expect(page.locator('.deliveries-rows > li').nth(i)).toContainText(id);
  }
});

test('the rows and the timeline open their work orders', async ({ page }) => {
  const { withDelivery, attention } = expected();
  await page.goto('/#/overview');
  const timeline = page.getByRole('region', { name: /^Deliveries, / });
  await expect(timeline.locator('.timeline-row')).toHaveCount(withDelivery.length);
  expect(await timeline.locator('.timeline-row').evaluateAll((all) => all.map((a) => a.getAttribute('href')))).toEqual(
    withDelivery.map((id) => `#/orders/${id}`),
  );
  await expect(timeline.locator('.today')).toHaveText(String(Number(SEED.today.slice(8))));
  for (const [i, id] of attention.entries()) {
    await expect(start(page).nth(i).getByRole('link')).toHaveAttribute('href', `#/orders/${id}`);
  }
  await page.getByRole('link', { name: 'Weekly report' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Deliveries this week' })).toBeVisible();
});

test('the counts stay right after a follow-up, an approval and a reset', async ({ page }) => {
  await page.goto('/#/overview');
  await expect(page.getByRole('link', { name: /waiting for Jo/ })).toHaveCount(0);
  await submitFollowUp(page);
  await toOverview(page);
  const submitted = expected({ waiting: [orderId] });
  await agrees(page, submitted);
  // The count holds documents and a follow-up, and says so.
  await expect(counts(page)).toContainText(`${submitted.groups.review.length - 1} documents, 1 follow-up`);
  await expect(start(page).first()).toContainText('follow-up is waiting for a decision');
  await page.getByRole('link', { name: '1 follow-up is waiting for Jo' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Review' })).toBeVisible();

  await page.getByRole('button', { name: 'Continue as Jo' }).click();
  await approveVersion1(page);
  await toOverview(page);
  await agrees(page, expected());
  await expect(start(page).filter({ hasText: orderId })).toContainText('follow-up approved');
  await expect(page.getByRole('link', { name: /waiting for Jo/ })).toHaveCount(0);

  await page.getByRole('button', { name: /Switch person/ }).filter({ visible: true }).click();
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await agrees(page, expected());
  await expect(start(page).filter({ hasText: orderId })).not.toContainText('approved');
});

test('the simulated date change moves the counts and the list, and is named', async ({ page }) => {
  await openReview(page);
  await page.getByText('Try a problem').click();
  await page.getByRole('button', { name: /^Move PO-318/ }).click();
  await toOverview(page);
  await agrees(page, expected({ moved: '2027-05-26', waiting: [orderId] }));
  await expect(page.getByText('This overview includes the simulated PO-318 date change.')).toBeVisible();
});

const VIEWS: Record<string, (page: Page) => Promise<unknown>> = {
  'at the start': (page) => page.goto('/#/overview'),
  'with a follow-up waiting': async (page) => {
    await submitFollowUp(page);
    await toOverview(page);
  },
  'with an approved follow-up': async (page) => {
    await openReview(page);
    await approveVersion1(page);
    await toOverview(page);
  },
};
for (const [name, open] of Object.entries(VIEWS)) {
  test(`overview ${name}: fits every width and has no accessibility violations`, async ({ page }) => {
    await open(page);
    await fits(page);
  });
}
