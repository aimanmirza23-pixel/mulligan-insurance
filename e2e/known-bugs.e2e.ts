import { expect } from '@playwright/test';
import { book, knownBug, nav, open, playDemo, report } from './helpers';

// ---- Claims and money ----

knownBug('releasing a held action that causes a loss opens a claim', async ({ page }) => {
  await open(page);
  await playDemo(page, 4);
  const before = (await book(page)).claims.length;
  await page.getByRole('button', { name: /Release action/ }).click();
  await expect.poll(async () => (await book(page)).claims.length).toBe(before + 1);
});

knownBug('a payment loss that already happened opens a claim', async ({ page }) => {
  await open(page, 'claimant');
  const before = (await book(page)).claims.length;
  await report(page, { agent: 'RefundFlow Agent', peril: 'wrong-recipient', lossMyr: 20000 });
  await expect.poll(async () => (await book(page)).claims.length).toBe(before + 1);
});

knownBug('claimant cannot turn missing evidence into a payout alone', async ({ page }) => {
  await open(page, 'claimant');
  await report(page, {
    agent: 'PayOps Agent', peril: 'wrong-recipient', lossMyr: 1000000, tick: ['Legacy path'],
    untick: ['Transaction / action log', 'Approval trail', 'Customer notification'],
  });
  await nav(page, 'Claims & decisions');
  await page.locator('tbody tr').first().click();
  await page.getByRole('button', { name: /Submit complete evidence/ }).click();
  await page.waitForTimeout(200);
  expect((await book(page)).claims.at(-1)!.payout).toBe(0);
});

knownBug('claimant cannot release their own held action', async ({ page }) => {
  await open(page);
  await playDemo(page, 4);
  await page.getByRole('button', { name: 'Claimant / Policyholder' }).click();
  await expect(page.getByText(/Held by/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Release action/ })).toHaveCount(0);
});

knownBug('suspending a policy does not void a claim from before the suspension', async ({ page }) => {
  await open(page);
  await nav(page, 'Agent portfolio');
  await page.locator('.card', { hasText: 'PayOps Agent' }).getByRole('button', { name: 'Suspend policy' }).click();
  await nav(page, 'Claims & decisions');
  await page.locator('tbody tr', { hasText: 'PayOps' }).filter({ hasText: 'Referred' }).click();
  await page.getByRole('button', { name: /evidence resubmission/ }).click();
  await expect(page.locator('.drawer')).not.toContainText('NO_POLICY');
});

knownBug('a normal refund in the demo queue is not blocked', async ({ page }) => {
  await open(page);
  await playDemo(page, 7);
  await expect.poll(async () => (await book(page)).incidents.at(-1)!.outcome).toBe('fine');
});

// ---- Guardrails and pricing ----

knownBug('a second recipient can be typed into the allowlist', async ({ page }) => {
  await open(page);
  await nav(page, 'Safety Studio');
  const input = page.locator('label', { hasText: 'Allowed recipients' }).locator('input');
  await input.press('ControlOrMeta+a');
  await input.pressSequentially('@a.example, @b.example');
  await expect(input).toHaveValue('@a.example, @b.example');
});

// ---- Register ----

knownBug('editing the form after binding does not claim the new agent is insured', async ({ page }) => {
  await open(page);
  await nav(page, 'Register & price');
  const name = page.getByPlaceholder('e.g. RefundFlow Agent');
  await name.fill('Alpha');
  await page.getByRole('button', { name: /^Bind policy/ }).click();
  await name.fill('Beta');
  await expect(page.getByText('Beta is now insured')).toHaveCount(0);
});

// ---- CSV lab ----

knownBug('CSV lab explains why a file was rejected', async ({ page }) => {
  await open(page);
  await nav(page, 'Stress test');
  await page.locator('textarea').fill('only a header');
  await page.getByRole('button', { name: /Run with vs/ }).click();
  await expect(page.getByText(/needs a header row/)).toBeVisible();
});

knownBug('CSV lab reports a non-numeric amount', async ({ page }) => {
  await open(page);
  await nav(page, 'Stress test');
  await page.locator('textarea').fill('record_type,agent_name,tool,peril,amount\nincident,RefundFlow Agent,money,duplicate-refund,abc');
  await page.getByRole('button', { name: /Run with vs/ }).click();
  await expect(page.getByText(/Invalid amount/)).toBeVisible();
});

// ---- UI ----

knownBug('loss-ratio bars are visible', async ({ page }) => {
  await open(page);
  await expect(page.locator('.bar-fill').first()).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
});

for (const [role, hidden] of [['claimant', 'Rates & guardrails'], ['officer', 'Safety Studio']] as const) {
  knownBug(`${role} is not offered a menu item they cannot open (${hidden})`, async ({ page }) => {
    await open(page, role);
    const item = page.locator('nav button', { hasText: hidden });
    if (await item.count()) {
      await item.click();
      await expect(page.locator('h1')).toContainText(hidden);
    }
  });
}

knownBug('dashboard fits a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(page.locator('h1')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
