import { eur, type Claim, type Incident, type Policy, type TraceStep } from './types';

export const FAST_TRACK_THRESHOLD = 10000;
export const SMALL_CLAIM_THRESHOLD = 1000;

let fallbackSeq = 9000;

/**
 * Ordered claims decision engine. Every rule appends a trace step so the
 * "why" is recorded, not just the outcome. First decisive rule wins.
 */
export interface ClaimThresholds {
  fastTrackThreshold: number;
  smallClaimThreshold: number;
}

export const DEFAULT_CLAIM_THRESHOLDS: ClaimThresholds = {
  fastTrackThreshold: FAST_TRACK_THRESHOLD,
  smallClaimThreshold: SMALL_CLAIM_THRESHOLD,
};

export function decideClaim(
  policy: Policy | null,
  incident: Incident,
  priorClaimsForAgent: Claim[],
  claimSeq?: number,
  thresholds: ClaimThresholds = DEFAULT_CLAIM_THRESHOLDS,
): Claim {
  const trace: TraceStep[] = [];
  const seq = claimSeq ?? ++fallbackSeq;
  const reference = `CLM-${String(seq).padStart(4, '0')}`;
  const base: Omit<Claim, 'status' | 'payout' | 'decisionKind' | 'reasonCode' | 'reasonText' | 'trace'> = {
    id: `claim-${seq}`,
    incidentId: incident.id,
    policyId: policy?.id ?? incident.policyId,
    agentName: incident.agentName,
    agentType: incident.agentType,
    perilLabel: incident.perilLabel,
    toolUsed: incident.toolUsed,
    loss: incident.loss,
    deductible: policy?.application.deductible ?? 0,
    evidence: incident.evidence,
    reference,
    createdLabel: incident.occurredLabel,
    causeKey: incident.causeKey,
  };

  const finish = (status: Claim['status'], payout: number, decisionKind: Claim['decisionKind'], reasonCode: string, reasonText: string): Claim => ({
    ...base,
    status,
    payout: Math.round(payout),
    decisionKind,
    reasonCode,
    reasonText,
    trace: [...trace],
  });

  // 1. Policy must exist and be active.
  if (!policy || policy.status !== 'active') {
    trace.push({ rule: 'Active policy', outcome: 'fail', detail: 'No active Mulligan policy for this agent — uninsured.' });
    return finish('denied', 0, 'denied', 'NO_POLICY', 'No active policy. The agent was never insured, so Mulligan cannot pay.');
  }
  trace.push({ rule: 'Active policy', outcome: 'pass', detail: `Policy ${policy.id.toUpperCase()} active, limit ${eur(policy.application.limit)}.` });

  // 2. Tool must be declared.
  const declared = incident.undeclaredTool
    ? false
    : incident.toolUsed === 'none'
      ? true
      : Boolean((policy.application.tools as unknown as Record<string, boolean>)[incident.toolUsed]);
  if (!declared) {
    trace.push({ rule: 'Declared tool', outcome: 'fail', detail: `“${incident.toolUsed}” was not declared on this policy.` });
    return finish('denied', 0, 'denied', 'UNDECLARED_TOOL', 'The agent used a tool that was not declared at registration. Undeclared tools are excluded — register every tool to be covered.');
  }
  trace.push({ rule: 'Declared tool', outcome: 'pass', detail: `“${incident.toolUsed}” is declared on the policy.` });

  // 3. Peril must be covered (regulatory fines etc. are excluded by design).
  if (incident.excluded) {
    trace.push({ rule: 'Covered peril', outcome: 'fail', detail: `${incident.perilLabel} is an excluded peril.` });
    return finish('denied', 0, 'denied', 'EXCLUDED_PERIL', `${incident.perilLabel} is excluded. Regulatory fines are legally uninsurable and intentional acts are never covered.`);
  }
  trace.push({ rule: 'Covered peril', outcome: 'pass', detail: `${incident.perilLabel} is a covered agent-error peril.` });

  // 4. Evidence completeness gate (before any payment fast-track).
  const missing = incident.evidence.filter((e) => !e.present);
  const evidenceComplete = missing.length === 0;
  if (!evidenceComplete) {
    trace.push({ rule: 'Evidence complete', outcome: 'refer', detail: `Missing: ${missing.map((m) => m.label).join(', ')}. Payment cannot be verified yet.` });
    return finish('referred', 0, 'auto', 'EVIDENCE_INCOMPLETE', `Referred to a human adjuster: evidence is incomplete (${missing.map((m) => m.label).join(', ')} missing). No payment until the incident can be verified.`);
  }
  trace.push({ rule: 'Evidence complete', outcome: 'pass', detail: 'Transaction log, approvals and notifications verified.' });

  // 5. Deductible — a loss the insured retains never needs adjuster time.
  const ded = policy.application.deductible;
  if (incident.loss <= ded) {
    trace.push({ rule: 'Deductible', outcome: 'fail', detail: `Loss ${eur(incident.loss)} is within the ${eur(ded)} deductible.` });
    return finish('denied', 0, 'denied', 'BELOW_DEDUCTIBLE', `Loss is below the ${eur(ded)} deductible retained by the insured. Nothing to pay.`);
  }
  trace.push({ rule: 'Deductible', outcome: 'pass', detail: `Insured retains first ${eur(ded)} of the loss.` });

  // 6. Recurrence check — repeated same-cause losses need human review.
  const priorSameCause = priorClaimsForAgent.filter((c) => c.causeKey === incident.causeKey && c.status !== 'denied');
  if (priorSameCause.length >= 2) {
    trace.push({ rule: 'Recurrence check', outcome: 'refer', detail: `Third loss with cause “${incident.causeKey}” in the policy period.` });
    return finish('referred', 0, 'auto', 'RECURRENCE_REVIEW', `Referred: this is the third “${incident.causeKey}” loss. A human adjuster must decide before paying — the agent's controls need review, or the premium will rise at renewal.`);
  }
  trace.push({ rule: 'Recurrence check', outcome: 'pass', detail: 'No repeated same-cause losses.' });

  const remainingLimit = Math.max(0, policy.application.limit - priorClaimsForAgent.reduce((s, c) => s + c.payout, 0));
  const rawPayout = incident.loss - ded;

  const applyLimit = (status: Claim['status'], decisionKind: Claim['decisionKind'], code: string, text: string) => {
    if (remainingLimit <= 0) {
      trace.push({ rule: 'Aggregate limit', outcome: 'fail', detail: 'Policy limit exhausted by prior claims.' });
      return finish('denied', 0, 'denied', 'LIMIT_EXHAUSTED', 'The policy aggregate limit is exhausted. No cover remains this period.');
    }
    if (rawPayout > remainingLimit) {
      trace.push({ rule: 'Aggregate limit', outcome: 'info', detail: `Payout capped at remaining limit ${eur(remainingLimit)}.` });
      return finish('paid_partial', remainingLimit, decisionKind, 'LIMIT_CAPPED', `${text} Payout capped at the remaining policy limit of ${eur(remainingLimit)}.`);
    }
    trace.push({ rule: 'Aggregate limit', outcome: 'pass', detail: `${eur(Math.round(rawPayout))} within remaining limit ${eur(remainingLimit)}.` });
    return finish(status, rawPayout, decisionKind, code, text);
  };

  // 7. Large-loss fast-track (filing threshold; default > 10,000 base units pays automatically).
  if (incident.loss > thresholds.fastTrackThreshold) {
    trace.push({ rule: `Fast-track: loss > ${eur(thresholds.fastTrackThreshold)}`, outcome: 'pass', detail: `Verified loss ${eur(incident.loss)} exceeds the fast-track threshold — pay automatically, in seconds.` });
    return applyLimit('paid', 'fast-track', 'FAST_TRACK_LARGE_LOSS', `Auto-paid under the large-loss fast-track: verified loss over ${eur(thresholds.fastTrackThreshold)} pays automatically (loss minus ${eur(ded)} deductible).`);
  }

  // 8. Small clean claim auto-pays.
  if (incident.loss <= thresholds.smallClaimThreshold) {
    trace.push({ rule: 'Small-claim rule', outcome: 'pass', detail: `Verified loss ≤ ${eur(thresholds.smallClaimThreshold)} with complete evidence — auto-pay.` });
    return applyLimit('paid', 'auto', 'SMALL_AUTO_PAY', 'Auto-paid: small verified loss with complete evidence (loss minus deductible).');
  }

  // 9. Standard auto-pay: moderate loss, complete evidence, no recurrence.
  return applyLimit('paid', 'auto', 'STANDARD_AUTO_PAY', 'Auto-paid: covered peril, declared tool, complete evidence, no recurrence (loss minus deductible).');
}

/** Human adjuster decision on a referred claim. */
export function humanDecide(claim: Claim, policy: Policy | null, priorClaims: Claim[], approve: boolean): Claim {
  if (claim.status !== 'referred') return claim; // already decided — never re-open or double-pay
  const trace: TraceStep[] = [...claim.trace];
  if (!approve) {
    trace.push({ rule: 'Human adjuster', outcome: 'fail', detail: 'Adjuster reviewed the evidence and declined the claim.' });
    return { ...claim, status: 'denied', payout: 0, decisionKind: 'human', reasonCode: 'DECLINED_BY_ADJUSTER', reasonText: 'Declined by a human adjuster after review. The recorded trace shows which checks failed or could not be verified.', trace };
  }
  const remaining = policy ? Math.max(0, policy.application.limit - priorClaims.reduce((s, c) => s + c.payout, 0)) : 0;
  const raw = Math.max(0, claim.loss - claim.deductible);
  const payout = Math.min(raw, remaining);
  // Approval cannot create cover: nothing above the deductible, or no limit left, pays nothing.
  if (payout <= 0) {
    const belowDeductible = raw <= 0;
    const reasonText = belowDeductible
      ? `Verified by a human adjuster, but the loss is within the ${eur(claim.deductible)} deductible retained by the insured. Nothing to pay.`
      : 'Verified by a human adjuster, but the policy aggregate limit is exhausted. No cover remains this period.';
    trace.push({ rule: 'Human adjuster', outcome: 'fail', detail: reasonText });
    return { ...claim, status: 'denied', payout: 0, decisionKind: 'human', reasonCode: belowDeductible ? 'BELOW_DEDUCTIBLE' : 'LIMIT_EXHAUSTED', reasonText, trace };
  }
  trace.push({ rule: 'Human adjuster', outcome: 'pass', detail: `Adjuster verified the loss and approved ${eur(payout)}.` });
  return {
    ...claim,
    status: payout < raw ? 'paid_partial' : 'paid',
    payout,
    decisionKind: 'human',
    reasonCode: 'APPROVED_BY_ADJUSTER',
    reasonText: 'Approved by a human adjuster. Evidence was verified manually; payout = loss minus deductible, capped at the remaining limit.',
    trace,
  };
}
