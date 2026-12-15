import { AGENT_TYPE_LABELS, type AgentType, type PortfolioState } from '../domain/types';

/** Cover that a manager has not approved yet earns nothing. */
const earnedOn = (p: PortfolioState['policies'][number]) =>
  p.status === 'pending' ? 0 : earnedFor(p.quote.premiumAnnual, p.inceptionDaysAgo);

export const earnedFor = (annualPremium: number, daysAgo: number) =>
  (annualPremium * Math.min(daysAgo, 90)) / 365;

export interface TypeRow {
  type: AgentType;
  label: string;
  agents: number;
  gwp: number;
  earned: number;
  paid: number;
  lossRatio: number;
  claims: number;
  incidents: number;
  failures: number;
  recommendation: string;
  recTone: 'up' | 'hold' | 'down';
}

export function perType(state: PortfolioState): TypeRow[] {
  const types = Object.keys(AGENT_TYPE_LABELS) as AgentType[];
  return types
    .map((type) => {
      const policies = state.policies.filter((p) => p.application.agentType === type);
      const ids = new Set(policies.map((p) => p.id));
      const gwp = policies.filter((p) => p.status === 'active').reduce((s, p) => s + p.quote.premiumAnnual, 0);
      const earned = policies.reduce((s, p) => s + earnedOn(p), 0);
      const typeClaims = state.claims.filter((c) => c.policyId && ids.has(c.policyId));
      const paid = typeClaims.reduce((s, c) => s + c.payout, 0);
      const typeIncidents = state.incidents.filter((i) => i.policyId && ids.has(i.policyId));
      const lr = earned > 0 ? paid / earned : 0;
      const rec =
        lr > 1.1 ? { recommendation: 'Reprice +35% at renewal, require controls', recTone: 'up' as const }
        : lr > 0.85 ? { recommendation: 'Reprice +20% at renewal', recTone: 'up' as const }
        : lr > 0.65 ? { recommendation: 'Reprice +10% at renewal', recTone: 'up' as const }
        : lr > 0.45 ? { recommendation: 'Hold price, monitor', recTone: 'hold' as const }
        : { recommendation: 'Eligible for −5% loyalty pricing', recTone: 'down' as const };
      return {
        type, label: AGENT_TYPE_LABELS[type], agents: policies.length, gwp,
        earned, paid, lossRatio: lr,
        claims: typeClaims.length,
        incidents: typeIncidents.length,
        failures: typeIncidents.filter((i) => i.outcome === 'failure').length,
        ...rec,
      };
    })
    .filter((r) => r.agents > 0)
    .sort((a, b) => b.lossRatio - a.lossRatio);
}

export interface Totals {
  gwp: number;
  earned: number;
  paid: number;
  lossRatio: number;
  underwritingResult: number;
  openReferrals: number;
  claimsCount: number;
  incidents: number;
  failures: number;
  paidClaims: number;
  deniedClaims: number;
}

export function totals(state: PortfolioState): Totals {
  const gwp = state.policies.filter((p) => p.status === 'active').reduce((s, p) => s + p.quote.premiumAnnual, 0);
  const earned = state.policies.reduce((s, p) => s + earnedOn(p), 0);
  const paid = state.claims.reduce((s, c) => s + c.payout, 0);
  return {
    gwp, earned, paid,
    lossRatio: earned > 0 ? paid / earned : 0,
    underwritingResult: earned - paid,
    openReferrals: state.claims.filter((c) => c.status === 'referred').length,
    claimsCount: state.claims.length,
    incidents: state.incidents.length,
    failures: state.incidents.filter((i) => i.outcome === 'failure').length,
    paidClaims: state.claims.filter((c) => c.status === 'paid' || c.status === 'paid_partial').length,
    deniedClaims: state.claims.filter((c) => c.status === 'denied').length,
  };
}

export interface GuardrailTotals {
  blocked: number;
  escalatedPending: number;
  escalatedReleased: number;
  bypassed: number;
  prevented: number;
  total: number;
}

export function guardrailTotals(state: PortfolioState): GuardrailTotals {
  const evs = state.guardrailEvents ?? [];
  return {
    blocked: evs.filter((e) => e.status === 'blocked').length,
    escalatedPending: evs.filter((e) => e.status === 'escalated_pending').length,
    escalatedReleased: evs.filter((e) => e.status === 'released').length,
    bypassed: evs.filter((e) => e.status === 'bypassed').length,
    prevented: evs.filter((e) => e.status === 'blocked').reduce((s, e) => s + e.preventedAmount, 0),
    total: evs.length,
  };
}

export const lrClass = (lr: number) => (lr > 1 ? 'bad' : lr > 0.65 ? 'warn' : 'good');
export const pct = (n: number, digits = 0) => `${(n * 100).toFixed(digits)}%`;

export function lrColor(lr: number) {
  if (lr > 1) return 'var(--coral)';
  if (lr > 0.65) return 'var(--amber)';
  return 'var(--lime)';
}
