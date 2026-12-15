import { expect, test } from '@playwright/test';
import { book, nav, open, playDemo, report } from './helpers';

const VIEWS = [
  'Underwriting dashboard', 'Register & price', 'Rates & guardrails', 'Safety Studio',
  'Incident feed', 'Claims & decisions', 'Agent portfolio', 'Stress test',
];

test('manager can open every view without runtime errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await open(page);
  for (const v of VIEWS) {
    await nav(page, v);
    await expect(page.locator('h1')).toContainText(v);
  }
  expect(errors).toEqual([]);
});

test('demo queue: bypassed duplicate refund fast-tracks to a paid claim', async ({ page }) => {
  await open(page);
  await playDemo(page, 3);
  await expect.poll(async () => (await book(page)).claims.at(-1))
    .toMatchObject({ loss: 18400, payout: 17400, reasonCode: 'FAST_TRACK_LARGE_LOSS' });
});

test('officer can approve a referred claim', async ({ page }) => {
  await open(page, 'officer');
  await nav(page, 'Claims & decisions');
  await page.locator('tbody tr', { hasText: 'Referred' }).first().click();
  await page.getByRole('button', { name: /Approve & pay/ }).click();
  await expect(page.locator('.drawer')).toContainText('APPROVED_BY_ADJUSTER');
});

test('claimant cannot approve a claim', async ({ page }) => {
  await open(page, 'claimant');
  await nav(page, 'Claims & decisions');
  await page.locator('tbody tr', { hasText: 'Referred' }).first().click();
  await expect(page.locator('.drawer')).toBeVisible();
  await expect(page.getByRole('button', { name: /Approve & pay/ })).toHaveCount(0);
});

test('binding a policy adds it to the portfolio and survives a reload', async ({ page }) => {
  await open(page);
  await nav(page, 'Register & price');
  await page.getByPlaceholder('e.g. RefundFlow Agent').fill('E2E Agent');
  await page.getByRole('button', { name: /^Bind policy/ }).click();
  await page.reload();
  await nav(page, 'Agent portfolio');
  await expect(page.locator('.card', { hasText: 'E2E Agent' })).toContainText('Active');
});

test('incident reported with missing evidence is referred, not paid', async ({ page }) => {
  await open(page, 'claimant');
  await report(page, { agent: 'PayOps Agent', peril: 'wrong-recipient', lossMyr: 100000, untick: ['Approval trail'], tick: ['Legacy path'] });
  await expect.poll(async () => (await book(page)).claims.at(-1))
    .toMatchObject({ status: 'referred', payout: 0, reasonCode: 'EVIDENCE_INCOMPLETE' });
});

test('CSV lab: sample data pays less with guardrails than without', async ({ page }) => {
  await open(page);
  await nav(page, 'Stress test');
  await page.getByRole('button', { name: 'Load sample CSV' }).click();
  const cells = page.locator('tr', { hasText: 'Total claims paid' }).locator('td');
  const money = async (i: number) => Number((await cells.nth(i).innerText()).replace(/\D/g, ''));
  expect(await money(1)).toBeGreaterThan(0);
  expect(await money(1)).toBeLessThan(await money(2));
});

test('changes in one tab appear in another', async ({ page, context }) => {
  await open(page);
  const other = await context.newPage();
  await open(other);
  await nav(other, 'Incident feed');
  await playDemo(page, 1);
  await expect(other.locator('.feed-item').first()).toContainText('order #8841');
});
