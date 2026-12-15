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
      if (txt.includes(label)) { await buttons.nth(i).click({ force: true }); return true; }
    }
    throw new Error(`nav ${label}`);
  };
  const role = (label) => page.locator('.role-btn').filter({ hasText: label });
  const kpiCount = () => page.locator('.kpis').count();

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForTimeout(900);

  out.pill = (await page.locator('.live-pill').innerText()).replace(/\s+/g, ' ');
  out.kpiManagerDemo = await kpiCount();
  await snap('01-demo-dashboard-manager');

  await role('Claimant / Policyholder').click({ force: true });
  await page.waitForTimeout(400);
  out.kpiClaimant = await kpiCount();
  await snap('02-demo-dashboard-claimant');

  await role('Claim Officer').click({ force: true });
  await page.waitForTimeout(400);
  out.kpiOfficer = await kpiCount();
  await snap('03-demo-dashboard-officer');

  await railClick('Claims & decisions');
  await page.waitForTimeout(500);
  await snap('04-demo-claims-officer');
  const row = page.locator('tr.clickable-row').first();
  if ((await row.count()) > 0) {
    await row.click({ force: true });
    await page.waitForTimeout(700);
    await snap('05-demo-claim-drawer');
    await page.locator('.drawer-scrim').click({ force: true }).catch(() => {});
  }

  await role('Manager').click({ force: true });
  await page.waitForTimeout(300);
  await railClick('Agent portfolio');
  await page.waitForTimeout(500);
  await snap('06-demo-agents-manager');

  await railClick('Rates & guardrails');
  await page.waitForTimeout(500);
  await snap('07-demo-rates-manager');

  await role('Claimant / Policyholder').click({ force: true });
  await page.waitForTimeout(300);
  await railClick('Safety Studio');
  await page.waitForTimeout(500);
  await snap('08-demo-safety-studio');

  await railClick('Register & price');
  await page.waitForTimeout(500);
  await snap('09-demo-register');

  await page.setViewportSize({ width: 980, height: 900 });
  await page.waitForTimeout(500);
  await snap('10-demo-mobile-980');

  return out;
}
