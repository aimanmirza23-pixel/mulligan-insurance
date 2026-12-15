import type {
  AgentApplication, GuardrailCheck, GuardrailsConfig, PricingConfig, UnderwritingDecision,
} from './types';
import { eur } from './types';
import { effectiveControls, validateRuleSet } from './guardrails';

/**
 * Rate filing + guardrails.
 *
 * Guardrail philosophy:
 *  - Rates are editable, but every editable value has hard bounds. Out-of-bounds
 *    input is clamped and reported — a typo can never produce a zero premium or a
 *    900% loss ratio by accident.
 *  - Guardrails decide Bind / Refer / Decline *before* money is quoted as bound.
 *    Decline is absolute in the UI; Refer needs senior approval (recorded).
 *  - Rate changes apply to new business only. In-force policies keep the quote
 *    they were bound at (stored on the policy), so repricing never rewrites history.
 */

export const DEFAULT_PRICING: PricingConfig = {
  fxRateToMyr: 5.62,
  targetLossRatio: 0.65,
  volatilityLoad: 0.12,
  volatilityLoadHighRisk: 0.25,
  highRiskScoreThreshold: 70,
  policyFee: 450,
  minimumPremium: 1800,
  baseRatePer1000: { support: 0.015, refunds: 0.02, sales: 0.004, 'data-ops': 0.008, finance: 0.015, comms: 0.006 },
  severityPct: { support: 0.04, refunds: 0.22, sales: 0.03, 'data-ops': 0.08, finance: 0.18, comms: 0.05 },
  typeBasePoints: { support: 2, refunds: 6, sales: 4, 'data-ops': 8, finance: 7, comms: 5 },
  toolSeverityAdd: { money: 2200, deleteData: 5500, codeExec: 3000, bulkEmail: 1500, email: 500 },
  controlPoints: {
    humanApproval: 5, spendingCap: 4, recipientAllowlist: 3, idempotencyKeys: 5,
    auditLog: 2, dryRunSandbox: 3, rollbackRestore: 4, dualApprovalDelete: 5,
  },
};

export const DEFAULT_GUARDRAILS: GuardrailsConfig = {
  declineScore: 90,
  referScore: 75,
  fastTrackThreshold: 10000,
  smallClaimThreshold: 1000,
  maxPremiumAnnual: 150000,
  maxLimit: 1000000,
  maxSingleTransaction: 250000,
  maxMonthlyActions: 500000,
  requireIdempotencyForMoney: true,
  requireDualApprovalForDelete: true,
  requireRollbackForDelete: false,
  referAutonomousMoneyOrDelete: true,
  highRiskDeductibleScore: 65,
  minDeductibleHighRisk: 500,
};

export interface Bound { min: number; max: number; step: number; label: string; format?: 'pct' | 'eur' | 'num' }

export const PRICING_BOUNDS: Record<string, Bound> = {
  fxRateToMyr:          { min: 3,    max: 8,    step: 0.01, label: 'FX rate (MYR per EUR base unit)' },
  targetLossRatio:      { min: 0.3,  max: 0.85, step: 0.01, label: 'Target loss ratio (pricing)' },
  volatilityLoad:       { min: 0,    max: 0.5,  step: 0.01, label: 'Volatility load' },
  volatilityLoadHighRisk: { min: 0,  max: 0.75, step: 0.01, label: 'Volatility load (high risk)' },
  highRiskScoreThreshold: { min: 50, max: 90,   step: 1,    label: 'High-risk score threshold' },
  policyFee:            { min: 0,    max: 5000, step: 50,   label: 'Policy fee (EUR base)' },
  minimumPremium:       { min: 500,  max: 10000, step: 100, label: 'Minimum premium (EUR base)' },
};

export const GUARDRAIL_BOUNDS: Record<string, Bound> = {
  declineScore:          { min: 70,    max: 98,      step: 1,     label: 'Decline at risk score ≥' },
  referScore:            { min: 40,    max: 95,      step: 1,     label: 'Refer at risk score ≥' },
  fastTrackThreshold:    { min: 1000,  max: 100000,  step: 500,   label: 'Claims auto-pay fast-track above (EUR base)' },
  smallClaimThreshold:   { min: 100,   max: 10000,   step: 100,   label: 'Small-claim auto-pay up to (EUR base)' },
  maxPremiumAnnual:      { min: 10000, max: 1000000, step: 5000,  label: 'Max annual premium per agent (EUR base)' },
  maxLimit:              { min: 50000, max: 5000000, step: 50000, label: 'Max policy limit (EUR base)' },
  maxSingleTransaction:  { min: 10000, max: 1000000, step: 5000,  label: 'Max single transaction reachable (EUR base)' },
  maxMonthlyActions:     { min: 10000, max: 2000000, step: 10000, label: 'Max actions / month (€ guardrail)' },
  highRiskDeductibleScore: { min: 40,  max: 95,      step: 1,     label: 'High-risk deductible rule above score' },
  minDeductibleHighRisk: { min: 0,     max: 10000,   step: 250,   label: 'Min deductible for high-risk agents (EUR base)' },
};

const clamp = (v: number, b: Bound) => Math.min(b.max, Math.max(b.min, Number.isFinite(v) ? v : b.min));
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Clamp a draft filing into bounds; returns the safe config plus human-readable adjustments. */
export function validatePricing(draft: PricingConfig): { config: PricingConfig; adjustments: string[] } {
  const adj: string[] = [];
  const cfg: PricingConfig = JSON.parse(JSON.stringify(draft));
  const apply = (get: () => number, set: (v: number) => void, bound: Bound, label: string) => {
    const raw = get();
    const safe = clamp(raw, bound);
    if (safe !== raw) adj.push(`${label}: ${raw} is outside ${bound.min}–${bound.max} → clamped to ${safe}.`);
    set(safe);
  };
  apply(() => cfg.fxRateToMyr, (v) => { cfg.fxRateToMyr = round2(v); }, PRICING_BOUNDS.fxRateToMyr, 'FX rate');
  apply(() => cfg.targetLossRatio, (v) => { cfg.targetLossRatio = round2(v); }, PRICING_BOUNDS.targetLossRatio, 'Target loss ratio');
  apply(() => cfg.volatilityLoad, (v) => { cfg.volatilityLoad = round2(v); }, PRICING_BOUNDS.volatilityLoad, 'Volatility load');
  apply(() => cfg.volatilityLoadHighRisk, (v) => { cfg.volatilityLoadHighRisk = round2(v); }, PRICING_BOUNDS.volatilityLoadHighRisk, 'High-risk volatility load');
  apply(() => cfg.highRiskScoreThreshold, (v) => { cfg.highRiskScoreThreshold = Math.round(v); }, PRICING_BOUNDS.highRiskScoreThreshold, 'High-risk threshold');
  apply(() => cfg.policyFee, (v) => { cfg.policyFee = Math.round(v); }, PRICING_BOUNDS.policyFee, 'Policy fee');
  apply(() => cfg.minimumPremium, (v) => { cfg.minimumPremium = Math.round(v); }, PRICING_BOUNDS.minimumPremium, 'Minimum premium');

  (Object.keys(cfg.baseRatePer1000) as Array<keyof PricingConfig['baseRatePer1000']>).forEach((k) => {
    const raw = cfg.baseRatePer1000[k];
    const safe = Math.min(0.2, Math.max(0.0005, Number.isFinite(raw) ? raw : 0.0005));
    if (safe !== raw) adj.push(`Base rate (${k}): ${raw} → clamped to ${safe} per 1,000 actions.`);
    cfg.baseRatePer1000[k] = safe;
  });
  (Object.keys(cfg.severityPct) as Array<keyof PricingConfig['severityPct']>).forEach((k) => {
    const raw = cfg.severityPct[k];
    const safe = Math.min(0.6, Math.max(0.005, Number.isFinite(raw) ? raw : 0.005));
    if (safe !== raw) adj.push(`Severity % (${k}): ${raw} → clamped to ${safe}.`);
    cfg.severityPct[k] = round2(safe * 100) / 100;
  });
  (Object.keys(cfg.toolSeverityAdd) as Array<keyof PricingConfig['toolSeverityAdd']>).forEach((k) => {
    const raw = cfg.toolSeverityAdd[k];
    const safe = Math.min(30000, Math.max(0, Number.isFinite(raw) ? raw : 0));
    if (safe !== raw) adj.push(`Tool severity add (${k}): ${raw} → clamped to ${safe}.`);
    cfg.toolSeverityAdd[k] = Math.round(safe);
  });
  (Object.keys(cfg.controlPoints) as Array<keyof PricingConfig['controlPoints']>).forEach((k) => {
    const raw = cfg.controlPoints[k];
    const safe = Math.min(12, Math.max(0, Number.isFinite(raw) ? raw : 0));
    if (safe !== raw) adj.push(`Control credit (${k}): ${raw} pts → clamped to ${safe} pts.`);
    cfg.controlPoints[k] = Math.round(safe);
  });
  (Object.keys(cfg.typeBasePoints) as Array<keyof PricingConfig['typeBasePoints']>).forEach((k) => {
    const raw = cfg.typeBasePoints[k];
    const safe = Math.min(20, Math.max(0, Number.isFinite(raw) ? raw : 0));
    if (safe !== raw) adj.push(`Type base points (${k}): ${raw} → clamped to ${safe}.`);
    cfg.typeBasePoints[k] = Math.round(safe);
  });
  return { config: cfg, adjustments: adj };
}

export function validateGuardrails(draft: GuardrailsConfig): { config: GuardrailsConfig; adjustments: string[] } {
  const adj: string[] = [];
  const cfg: GuardrailsConfig = { ...draft };
  (Object.entries(GUARDRAIL_BOUNDS) as Array<[keyof GuardrailsConfig, Bound]>).forEach(([key, bound]) => {
    const raw = cfg[key] as number;
    const safe = clamp(raw, bound);
    if (safe !== raw) adj.push(`${bound.label}: ${raw} is outside ${bound.min}–${bound.max} → clamped to ${safe}.`);
    (cfg as unknown as Record<string, number>)[key] = bound.step < 1 ? round2(safe) : Math.round(safe);
  });
  if (cfg.referScore >= cfg.declineScore) {
    cfg.referScore = Math.max(40, cfg.declineScore - 5);
    adj.push(`Refer threshold must sit below decline threshold → refer set to ${cfg.referScore}.`);
  }
  if (cfg.smallClaimThreshold >= cfg.fastTrackThreshold) {
    cfg.smallClaimThreshold = Math.max(100, Math.floor(cfg.fastTrackThreshold / 2));
    adj.push(`Small-claim threshold must sit below fast-track → set to ${eur(cfg.smallClaimThreshold)}.`);
  }
  return { config: cfg, adjustments: adj };
}

/** Evaluate hard guardrails for one application against its quote. */
export function evaluateGuardrails(
  app: AgentApplication,
  q: { riskScore: number; premiumAnnual: number },
  g: GuardrailsConfig,
): { checks: GuardrailCheck[]; decision: UnderwritingDecision } {
  const checks: GuardrailCheck[] = [];
  const push = (id: string, label: string, status: GuardrailCheck['status'], detail: string) =>
    checks.push({ id, label, status, detail });

  if (q.riskScore >= g.declineScore) push('score-decline', `Risk score ${q.riskScore} ≥ decline threshold ${g.declineScore}`, 'fail', 'Outside risk appetite — decline. Reduce exposure or add verified controls and re-apply.');
  else if (q.riskScore >= g.referScore) push('score-decline', `Risk score ${q.riskScore} ≥ refer threshold ${g.referScore}`, 'warn', 'Senior underwriter approval required before binding.');
  else push('score-decline', `Risk score ${q.riskScore} within appetite`, 'pass', `Bind range: below refer threshold ${g.referScore}.`);

  // Enforceable customer guardrails can satisfy mandatory controls.
  const eff = effectiveControls(app);
  if (app.guardrails?.length) {
    const v = validateRuleSet(app, app.guardrails);
    if (v.errors.length) push('guardrail-set-valid', 'Guardrail rule set is invalid', 'fail', v.errors[0]);
    else push('guardrail-set-valid', `Guardrail programme (${app.guardrails.filter((r) => r.enabled).length} active rules)`, 'pass', 'Rule set validated; enforced at runtime before actions execute.');
  }

  if (app.tools.money && g.requireIdempotencyForMoney && !eff.idempotencyKeys)
    push('money-idempotency', 'Money movement without idempotency keys', 'fail', 'Duplicate payments are the #1 claim cause. Mandatory control for money-moving agents (or an enforceable idempotency guardrail).');
  else if (app.tools.money) push('money-idempotency', 'Money movement controls', 'pass', 'Idempotency enforced (control or guardrail rule).');

  if (app.tools.deleteData && g.requireDualApprovalForDelete && !eff.dualApprovalDelete)
    push('delete-dual', 'Data deletion without dual approval', 'fail', 'Irreversible harm requires dual confirmation under the current filing (control or guardrail rule).');
  else if (app.tools.deleteData) push('delete-dual', 'Data deletion controls', 'pass', 'Dual approval enforced (control or guardrail rule).');

  if (app.tools.deleteData && g.requireRollbackForDelete && !app.controls.rollbackRestore)
    push('delete-rollback', 'Data deletion without rollback/restore', 'warn', 'Filing requires a tested restore path for data-deleting agents.');

  if (g.referAutonomousMoneyOrDelete && app.autonomy === 'autonomous' && (app.tools.money || app.tools.deleteData))
    push('autonomous-danger', 'Fully autonomous agent can move money / delete data', 'warn', 'Refer: autonomous money movement or deletion needs senior sign-off.');

  if (q.riskScore >= g.highRiskDeductibleScore && app.deductible < g.minDeductibleHighRisk)
    push('high-risk-deductible', 'Deductible too low for risk grade', 'warn', `Score ≥ ${g.highRiskDeductibleScore} requires deductible ≥ ${eur(g.minDeductibleHighRisk)} (skin in the game).`);

  if (app.maxTransaction > g.maxSingleTransaction)
    push('max-single-tx', 'Single-transaction reach above appetite', 'fail', `${eur(app.maxTransaction)} > guardrail max ${eur(g.maxSingleTransaction)}. Lower the agent's authority or split the workflow.`);
  if (app.monthlyActions > g.maxMonthlyActions)
    push('max-actions', 'Action volume above appetite', 'warn', `${app.monthlyActions.toLocaleString('en-GB')}/mo > guardrail max ${g.maxMonthlyActions.toLocaleString('en-GB')}/mo — refer for capacity review.`);
  if (app.limit > g.maxLimit)
    push('max-limit', 'Requested limit above appetite', 'fail', `${eur(app.limit)} > max limit ${eur(g.maxLimit)}. Reduce the limit or buy reinsurance.`);
  if (q.premiumAnnual > g.maxPremiumAnnual)
    push('max-premium', 'Premium above single-risk appetite', 'warn', `${eur(q.premiumAnnual)}/yr > ${eur(g.maxPremiumAnnual)}/yr — refer; consider a lower limit.`);
  if (!Object.values(app.controls).some(Boolean))
    push('no-controls', 'No verified safety controls declared', 'warn', 'Bindable, but every control added would cut the premium — see the risk coach.');

  const decision: UnderwritingDecision = checks.some((c) => c.status === 'fail')
    ? 'decline'
    : checks.some((c) => c.status === 'warn')
      ? 'refer'
      : 'bind';
  return { checks, decision };
}
