import { eur, type AgentApplication, type ControlKey, type GuardrailsConfig, type PricingConfig, type Quote, type RiskFactor } from './types';
import { DEFAULT_GUARDRAILS, DEFAULT_PRICING, evaluateGuardrails } from './rates';

/** Legacy export: default control credits from the default filing. */
export const CONTROL_POINTS: Record<ControlKey, number> = DEFAULT_PRICING.controlPoints;

function tierPoints(value: number, tiers: Array<[number, number]>): number {
  for (const [max, pts] of tiers) if (value <= max) return pts;
  return tiers[tiers.length - 1][1];
}

export function gradeFor(score: number): Quote['grade'] {
  if (score < 30) return 'A';
  if (score < 50) return 'B';
  if (score < 65) return 'C';
  if (score < 80) return 'D';
  return 'E';
}

/**
 * Price one application under a rate filing.
 * Defaults reproduce the original calibration exactly; pass edited configs
 * (validated/clamped by rates.ts) to price under a changed filing.
 */
export function quote(
  app: AgentApplication,
  pricing: PricingConfig = DEFAULT_PRICING,
  guardrails: GuardrailsConfig = DEFAULT_GUARDRAILS,
): Quote {
  const factors: RiskFactor[] = [];

  const txPts = tierPoints(app.maxTransaction, [
    [500, 2], [2000, 6], [10000, 12], [50000, 20], [250000, 28], [Infinity, 34],
  ]);
  factors.push({ label: 'Largest single transaction', points: txPts, note: `Up to ${eur(app.maxTransaction)} reachable per action` });

  const volPts = tierPoints(app.monthlyActions, [
    [1000, 0], [10000, 4], [50000, 8], [200000, 12], [1000000, 16], [Infinity, 20],
  ]);
  factors.push({ label: 'Action volume', points: volPts, note: `${app.monthlyActions.toLocaleString('en-GB')} actions / month` });

  const toolDefs: Array<[keyof AgentApplication['tools'], number, string]> = [
    ['money', 14, 'Can move money'],
    ['deleteData', 16, 'Can delete / mutate data'],
    ['codeExec', 10, 'Can execute code'],
    ['bulkEmail', 8, 'Can send bulk email'],
    ['email', 5, 'Can send email'],
    ['crmAccess', 3, 'Access to customer records'],
  ];
  for (const [key, pts, note] of toolDefs) {
    if (app.tools[key]) factors.push({ label: note, points: pts, note: 'Declared tool on the policy' });
  }

  const autoPts = app.autonomy === 'autonomous' ? 15 : app.autonomy === 'semi' ? 7 : 0;
  factors.push({
    label: 'Autonomy',
    points: autoPts,
    note: app.autonomy === 'autonomous' ? 'Acts without human review' : app.autonomy === 'semi' ? 'Human approval above threshold' : 'Every action supervised',
  });

  const dataPts = app.dataSensitivity === 'financial-prod' ? 15 : app.dataSensitivity === 'pii' ? 9 : app.dataSensitivity === 'internal' ? 4 : 0;
  factors.push({
    label: 'Data sensitivity',
    points: dataPts,
    note: { public: 'Public data only', internal: 'Internal data', pii: 'Customer PII', 'financial-prod': 'Financial / production data' }[app.dataSensitivity],
  });

  factors.push({ label: 'Inherent risk of agent type', points: pricing.typeBasePoints[app.agentType], note: 'Historical failure propensity for this agent class' });

  let gross = factors.reduce((s, f) => s + f.points, 0);

  for (const [key, pts] of Object.entries(pricing.controlPoints) as Array<[ControlKey, number]>) {
    if (app.controls[key]) {
      factors.push({ label: `Control: ${key}`, points: -pts, note: 'Verified safety control in place' });
      gross -= pts;
    }
  }

  const riskScore = Math.max(3, Math.min(98, gross));

  // --- Premium waterfall (fully explainable arithmetic, driven by the filing) ---
  const annualActions = app.monthlyActions * 12;
  const freqMult = 0.35 + riskScore / 45;
  const expectedClaimsPerYear = (annualActions / 1000) * pricing.baseRatePer1000[app.agentType] * freqMult;

  let avgSeverity = app.maxTransaction * pricing.severityPct[app.agentType];
  if (app.tools.money) avgSeverity += pricing.toolSeverityAdd.money;
  if (app.tools.deleteData) avgSeverity += pricing.toolSeverityAdd.deleteData;
  if (app.tools.codeExec) avgSeverity += pricing.toolSeverityAdd.codeExec;
  if (app.tools.bulkEmail) avgSeverity += pricing.toolSeverityAdd.bulkEmail;
  if (app.tools.email) avgSeverity += pricing.toolSeverityAdd.email;
  avgSeverity = Math.max(250, Math.min(avgSeverity, app.limit * 0.6, 75000));

  const expectedLoss = expectedClaimsPerYear * avgSeverity;
  const highRisk = riskScore >= pricing.highRiskScoreThreshold;
  const catLoad = expectedLoss * (highRisk ? pricing.volatilityLoadHighRisk : pricing.volatilityLoad);
  const loadedLoss = expectedLoss + catLoad;
  const grossedUp = loadedLoss / pricing.targetLossRatio;

  const limitRatio = app.limit / Math.max(1, app.maxTransaction);
  const limitFactor = limitRatio < 2 ? 0.88 : limitRatio < 5 ? 1.0 : limitRatio < 12 ? 1.1 : 1.18;
  const dedCredit = app.deductible >= 10000 ? 0.1 : app.deductible >= 5000 ? 0.07 : app.deductible >= 1000 ? 0.04 : app.deductible >= 500 ? 0.02 : app.deductible >= 100 ? 0.01 : 0;

  let premium = grossedUp * limitFactor * (1 - dedCredit) + pricing.policyFee;
  premium = Math.max(pricing.minimumPremium, Math.round(premium));

  const pct = (n: number) => `${(n * 100).toFixed(0)}%`;
  const waterfall = [
    { label: 'Expected claims (frequency × severity)', amount: Math.round(expectedLoss), note: `${expectedClaimsPerYear.toFixed(1)} claims/yr × ${eur(Math.round(avgSeverity))} avg severity` },
    { label: highRisk ? `Volatility / catastrophe load (${pct(pricing.volatilityLoadHighRisk)})` : `Volatility load (${pct(pricing.volatilityLoad)})`, amount: Math.round(catLoad), note: 'Uncertainty in failure frequency for AI agents' },
    { label: `Expenses & margin gross-up (to ${pct(pricing.targetLossRatio)} target LR)`, amount: Math.round(grossedUp - loadedLoss), note: `Priced to a ${pct(pricing.targetLossRatio)} target loss ratio` },
    { label: `Policy limit factor (×${limitFactor.toFixed(2)})`, amount: Math.round(grossedUp * (limitFactor - 1)), note: `Limit is ${limitRatio.toFixed(1)}× largest transaction` },
    { label: `Deductible credit (−${(dedCredit * 100).toFixed(0)}%)`, amount: -Math.round(grossedUp * limitFactor * dedCredit), note: `Insured retains first ${eur(app.deductible)}` },
    { label: 'Policy fee', amount: Math.round(pricing.policyFee), note: 'Fixed policy administration' },
  ];

  const beforeMinimum = grossedUp * limitFactor * (1 - dedCredit) + pricing.policyFee;
  if (premium > Math.round(beforeMinimum)) {
    waterfall.push({ label: 'Minimum premium top-up', amount: Math.round(premium - beforeMinimum), note: `Raised to the ${eur(pricing.minimumPremium)} minimum premium` });
  }

  const { checks, decision } = evaluateGuardrails(app, { riskScore, premiumAnnual: premium }, guardrails);

  return {
    riskScore,
    grade: gradeFor(riskScore),
    factors,
    waterfall,
    premiumAnnual: premium,
    premiumMonthly: Math.round(premium / 12),
    expectedClaimsPerYear: Math.round(expectedClaimsPerYear * 10) / 10,
    avgSeverity: Math.round(avgSeverity),
    expectedLossAnnual: Math.round(expectedLoss),
    guardrailChecks: checks,
    underwritingDecision: decision,
  };
}

/** Premium / score delta if a single control were toggled — powers the risk coach. */
export function controlDelta(
  app: AgentApplication,
  key: ControlKey,
  pricing: PricingConfig = DEFAULT_PRICING,
  guardrails: GuardrailsConfig = DEFAULT_GUARDRAILS,
): { scoreDelta: number; premiumDelta: number } {
  const before = quote(app, pricing, guardrails);
  const toggled: AgentApplication = {
    ...app,
    controls: { ...app.controls, [key]: !app.controls[key] },
  };
  const after = quote(toggled, pricing, guardrails);
  return { scoreDelta: after.riskScore - before.riskScore, premiumDelta: after.premiumAnnual - before.premiumAnnual };
}
