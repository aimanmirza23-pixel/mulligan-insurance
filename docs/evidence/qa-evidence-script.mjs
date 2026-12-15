export default async function run(page) {
  const dir = 'C:\\Users\\Acer\\Desktop\\Hackathon Event\\docs\\evidence';
  const out = {};
  const snap = async (name) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(450);
    await page.screenshot({ path: `${dir}\\${name}.png`, fullPage: false });
    out[name] = 'ok';
  };
  const railClick = async (label) => {
    const buttons = page.locator('.nav-btn');
    const n = await buttons.count();
    for (let i = 0; i < n; i++) {
      const txt = await buttons.nth(i).innerText();
      if (txt.includes(label)) { await buttons.nth(i).click(); return true; }
    }
    return false;
  };
  const role = (label) => page.locator('.role-btn').filter({ hasText: label });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => localStorage.clear());
  await page.waitForTimeout(400);
  // Empty book: no KPI strip for anyone yet
  out.emptyKpisManager = await page.locator('.kpis').count();
  await snap('01-live-empty-manager');

  await role('Claimant / Policyholder').click({ force: true });
  await page.waitForTimeout(350);
  out.emptyClaimantHasKpis = await page.locator('.kpis').count();
  await snap('02-live-empty-claimant');

  // Register a real agent as manager (binds directly)
  await role('Manager').click({ force: true });
  await page.waitForTimeout(300);
  await railClick('Register & price');
  await page.waitForTimeout(500);
  const nameInput = page.locator('input').first();
  await nameInput.fill('Acme Support Agent');
  await page.locator('input').nth(1).fill('Acme Sdn Bhd');
  await snap('03-live-register');
  const bind = page.getByRole('button', { name: /Bind policy|Submit for manager approval|Bind with senior approval/i }).first();
  await bind.click({ force: true });
  await page.waitForTimeout(900);
  out.bound = true;

  // Manager dashboard now shows KPIs; claimant does not
  await railClick('Underwriting dashboard');
  await page.waitForTimeout(500);
  out.kpisManager = await page.locator('.kpis').count();
  await snap('04-live-manager-kpis');

  await role('Claimant / Policyholder').click({ force: true });
  await page.waitForTimeout(400);
  out.kpisClaimant = await page.locator('.kpis').count();
  await snap('05-live-claimant-no-kpis');

  // Claimant reports a real incident in RM
  await railClick('Incident feed');
  await page.waitForTimeout(500);
  // Choose a covered peril for this agent's declared tools, then a clean auto-pay loss
  await page.locator('select').nth(1).selectOption({ label: 'Incorrect customer commitment' });
  await page.locator('input[type=number]').first().fill('25000');
  await page.getByText('Submit incident').click({ force: true });
  await page.waitForTimeout(1000);
  const feedText = await page.locator('body').innerText();
  out.claimOpened = /CLM-\d+/.test(feedText);
  out.reason = (feedText.match(/AUTO_PAY|FAST_TRACK_LARGE_LOSS|EVIDENCE_INCOMPLETE|UNDECLARED_TOOL|NO_POLICY|HELD|BLOCKED/) ?? ['none'])[0];
  await snap('06-live-incident-reported');

  // Manager sees the new claim and the KPI strip
  await role('Manager').click({ force: true });
  await page.waitForTimeout(350);
  await railClick('Underwriting dashboard');
  await page.waitForTimeout(500);
  await snap('07-live-manager-after-claim');

  // Officer sees the claim and the KPI strip stays hidden there too (check dashboard)
  await role('Claim Officer').click({ force: true });
  await page.waitForTimeout(350);
  await railClick('Underwriting dashboard');
  await page.waitForTimeout(400);
  out.kpisOfficer = await page.locator('.kpis').count();
  await railClick('Claims');
  await page.waitForTimeout(500);
  await snap('08-live-claims-officer');

  return out;
}
