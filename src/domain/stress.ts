import { mulberry32, randomIncident } from './incidents';
import { decideClaim } from './claims';
import type { Policy } from './types';

export interface MonthStressResult {
  incidents: number;
  failures: number;
  claimsPaid: number;
  denied: number;
  referred: number;
  totalPaid: number;
  earnedPremiumMonth: number;
  lossRatioMonth: number;
  netPaidAfterReinsurance: number;
  reinsuranceCost: number;
}

export interface MonteCarloResult {
  runs: number;
  meanLossRatio: number;
  p50: number;
  p95: number;
  p99: number;
  worst: number;
  ruinProbability: number; // % of months where claims > earned + free capital
  meanPaid: number;
  histogram: Array<{ from: number; to: number; count: number }>;
}

const CAPITAL_FREE = 120_000;

/** Poisson sample (Knuth), split into chunks so large means neither truncate nor underflow. */
function poisson(rng: () => number, mean: number) {
  let total = 0;
  for (let left = mean; left > 0; left -= 30) {
    const limit = Math.exp(-Math.min(left, 30));
    let prob = rng();
    while (prob > limit) { total++; prob *= rng(); }
  }
  return total;
}

function normal(rng: () => number) {
  // Box–Muller
  let u = 0, v = 0;
  while (u === 0) u = rng();
  v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Simulate exactly N incidents across the portfolio in one month, through the real claims engine. */
export function stressMonth(policies: Policy[], seed: number, incidentCount = 100, reinsuranceShare = 0): MonthStressResult {
  const rng = mulberry32(seed);
  const active = policies.filter((p) => p.status === 'active');
  const earned = active.reduce((s, p) => s + p.quote.premiumAnnual, 0) / 12;
  let failures = 0, claimsPaid = 0, denied = 0, referred = 0, totalPaid = 0;
  const localClaims: Array<ReturnType<typeof decideClaim>> = [];

  if (!active.length) return { incidents: 0, failures: 0, claimsPaid: 0, denied: 0, referred: 0, totalPaid: 0, earnedPremiumMonth: 0, lossRatioMonth: 0, netPaidAfterReinsurance: 0, reinsuranceCost: 0 };

  for (let i = 0; i < incidentCount; i++) {
    // Weight agent selection by action volume.
    const totalActions = active.reduce((s, p) => s + p.application.monthlyActions, 0);
    let r = rng() * totalActions;
    let policy = active[0];
    for (const p of active) { r -= p.application.monthlyActions; if (r <= 0) { policy = p; break; } }

    const inc = randomIncident(policy, rng, i + 1, 'live');
    if (inc.outcome !== 'failure') continue;
    failures++;
    const claim = decideClaim(policy, inc, localClaims.filter((c) => c.policyId === policy.id), 50000 + i);
    localClaims.push(claim);
    if (claim.status === 'paid' || claim.status === 'paid_partial') { claimsPaid++; totalPaid += claim.payout; }
    else if (claim.status === 'denied') denied++;
    else referred++;
  }

  const reinsuranceCost = earned * 0.62 * reinsuranceShare; // cede 62% of premium pro-rata on the ceded share
  return {
    incidents: incidentCount,
    failures, claimsPaid, denied, referred,
    totalPaid,
    earnedPremiumMonth: Math.round(earned),
    lossRatioMonth: earned ? totalPaid / earned : 0,
    netPaidAfterReinsurance: Math.round(totalPaid * (1 - reinsuranceShare)),
    reinsuranceCost: Math.round(reinsuranceCost),
  };
}

/** Monte-Carlo: N simulated months from each policy's expected frequency/severity. */
export function monteCarlo(policies: Policy[], seed: number, runs = 2000, reinsuranceShare = 0): MonteCarloResult {
  const rng = mulberry32(seed);
  const active = policies.filter((p) => p.status === 'active');
  const earned = active.reduce((s, p) => s + p.quote.premiumAnnual, 0) / 12;
  const ratios: number[] = [];
  let ruin = 0;
  let totalPaidSum = 0;

  for (let run = 0; run < runs; run++) {
    let paid = 0;
    for (const p of active) {
      const expectedPerMonth = p.quote.expectedClaimsPerYear / 12;
      const n = poisson(rng, expectedPerMonth);
      for (let i = 0; i < n; i++) {
        if (rng() < 0.12) continue; // denied / excluded share
        const severity = Math.max(100, p.quote.avgSeverity * Math.exp(normal(rng) * 0.9));
        const payout = Math.min(Math.max(0, severity - p.application.deductible), p.application.limit);
        paid += payout * (1 - reinsuranceShare);
      }
    }
    ratios.push(earned ? paid / earned : 0);
    totalPaidSum += paid;
    if (paid > earned + CAPITAL_FREE) ruin++;
  }

  ratios.sort((a, b) => a - b);
  const q = (f: number) => ratios[Math.min(ratios.length - 1, Math.floor(f * ratios.length))] ?? 0;

  const bins = 14;
  const max = Math.max(2, q(0.999));
  const histogram: MonteCarloResult['histogram'] = [];
  for (let i = 0; i < bins; i++) {
    const from = (max / bins) * i, to = (max / bins) * (i + 1);
    const count = ratios.filter((r) => r >= from && (i === bins - 1 || r < to)).length;
    histogram.push({ from, to, count });
  }

  return {
    runs,
    meanLossRatio: ratios.reduce((s, r) => s + r, 0) / Math.max(1, ratios.length),
    p50: q(0.5), p95: q(0.95), p99: q(0.99), worst: q(1),
    ruinProbability: (ruin / runs) * 100,
    meanPaid: totalPaidSum / runs,
    histogram,
  };
}
