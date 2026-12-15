import { test, type Page } from '@playwright/test';
import type { PortfolioState, Role } from '../src/domain/types';

export async function open(page: Page, role: Role = 'manager') {
  await page.addInitScript((r) => localStorage.setItem('mulligan-role', r), role);
  await page.goto('/');
}

export const nav = (page: Page, title: string) =>
  page.locator('nav button', { hasText: title }).click();

/** The live book, as persisted by the app. */
export const book = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('mulligan-v1')!)) as Promise<PortfolioState>;

export async function playDemo(page: Page, steps: number) {
  await nav(page, 'Incident feed');
  for (let i = 0; i < steps; i++) await page.getByRole('button', { name: /^Step/ }).click();
}

export async function report(page: Page, r: { agent: string; peril: string; lossMyr: number; untick?: string[]; tick?: string[] }) {
  await nav(page, 'Incident feed');
  await page.locator('select').nth(0).selectOption({ label: r.agent });
  await page.locator('select').nth(1).selectOption(r.peril);
  await page.locator('input[type=number]').fill(String(r.lossMyr));
  for (const label of [...(r.untick ?? []), ...(r.tick ?? [])])
    await page.locator('label.check-row', { hasText: label }).locator('input').click();
  await page.getByRole('button', { name: /Submit incident/ }).click();
}

/**
 * A test for correct behaviour the app does not have yet. It is expected to
 * fail; once the bug is fixed Playwright reports "expected to fail, but passed"
 * and you should change knownBug(...) to test(...).
 * Set STRICT=1 to run these as ordinary tests and see the real failures.
 */
export const knownBug = process.env.STRICT ? test : test.fail;
