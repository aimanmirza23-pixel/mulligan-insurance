export type AgentType = 'support' | 'refunds' | 'sales' | 'data-ops' | 'finance' | 'comms';

export const AGENT_TYPE_LABELS: Record<AgentType, string> = {
  support: 'Customer Support',
  refunds: 'Refunds & Billing',
  sales: 'Sales Outreach',
  'data-ops': 'Data Operations',
  finance: 'Finance Operations',
  comms: 'Comms & Marketing',
};

export interface Tools {
  money: boolean;
  email: boolean;
  bulkEmail: boolean;
  deleteData: boolean;
  codeExec: boolean;
  crmAccess: boolean;
}

export const TOOL_LABELS: Record<keyof Tools, string> = {
  money: 'Move money / issue refunds',
  email: 'Send email',
  bulkEmail: 'Bulk email / campaigns',
  deleteData: 'Delete or mutate data',
  codeExec: 'Execute code / scripts',
  crmAccess: 'CRM & customer records',
};

export type ControlKey =
  | 'humanApproval'
  | 'spendingCap'
  | 'recipientAllowlist'
  | 'idempotencyKeys'
  | 'auditLog'
  | 'dryRunSandbox'
  | 'rollbackRestore'
  | 'dualApprovalDelete';

export type Controls = Record<ControlKey, boolean>;

export const CONTROL_LABELS: Record<ControlKey, string> = {
  humanApproval: 'Human approval above a threshold',
  spendingCap: 'Hard spending / transaction cap',
  recipientAllowlist: 'Recipient allowlist (verified contacts only)',
  idempotencyKeys: 'Idempotency keys (no duplicate payments)',
  auditLog: 'Full audit log on every action',
  dryRunSandbox: 'Dry-run / sandbox before production',
  rollbackRestore: 'Rollback & restore (undo within 24h)',
  dualApprovalDelete: 'Dual confirmation for destructive actions',
};

export type Autonomy = 'supervised' | 'semi' | 'autonomous';
export type DataSensitivity = 'public' | 'internal' | 'pii' | 'financial-prod';

export type GuardrailAction = 'block' | 'escalate';
export type GuardrailCategory = 'safety' | 'security';
export type GuardrailKind =
  | 'killSwitch' | 'amountCap' | 'approvalThreshold' | 'velocity' | 'duplicateFingerprint'
  | 'idempotencyRequired' | 'recipientAllowlist' | 'recipientBlocklist' | 'dataScope'
  | 'freezeWindow' | 'dualApproval' | 'piiBlock' | 'secretsBlock' | 'injectionBlock' | 'auditRequired';

/** One customer-authored, enforceable runtime guardrail rule (template-based, never arbitrary code). */
export interface GuardrailRule {
  id: string;
  label: string;
  kind: GuardrailKind;
  category: GuardrailCategory;
  /** What happens when the rule triggers. */
  action: GuardrailAction;
  appliesTo: Array<keyof Tools> | 'all';
  enabled: boolean;
  source: 'recommended' | 'customer' | 'system';
  maxAmount?: number | null;
  approvalThreshold?: number | null;
  maxPerHour?: number | null;
  allowedRecipients?: string[];
  blockedRecipients?: string[];
  allowedTables?: string[];
  freezeStartHour?: number | null;
  freezeEndHour?: number | null;
}

/** A proposed agent action about to execute — the unit guardrails evaluate. */
export interface AgentAction {
  id: string;
  policyId: string | null;
  agentName: string;
  agentType: AgentType | 'uninsured';
  tool: keyof Tools | 'none' | 'undeclared-script';
  peril: string;
  perilLabel: string;
  amount: number;
  recipient?: string;
  table?: string;
  hour?: number;
  containsPii?: boolean;
  containsSecret?: boolean;
  inboundText?: string;
  duplicateFingerprint?: boolean;
  approvedByHuman?: boolean;
  dualApproved?: boolean;
  idempotencyKey?: string;
  bypassGuardrails?: boolean;
  /** Same-agent actions already seen this hour (velocity rules). */
  actionsThisHour?: number;
}

export type GuardrailVerdictKind = 'allow' | 'block' | 'escalate' | 'bypassed';

export interface GuardrailAuditStep {
  rule: string;
  outcome: 'pass' | 'trigger' | 'skip' | 'info';
  detail: string;
}

export interface GuardrailVerdict {
  verdict: GuardrailVerdictKind;
  ruleId?: string;
  ruleLabel?: string;
  reason: string;
  preventedAmount: number;
  audit: GuardrailAuditStep[];
}

export type GuardrailEventStatus = 'blocked' | 'escalated_pending' | 'released' | 'bypassed' | 'allowed_alert';

export interface GuardrailEvent {
  id: string;
  policyId: string | null;
  agentName: string;
  tool: string;
  perilLabel: string;
  amount: number;
  verdict: GuardrailVerdictKind;
  status: GuardrailEventStatus;
  ruleId?: string;
  ruleLabel?: string;
  reason: string;
  preventedAmount: number;
  source: 'seed' | 'live' | 'demo' | 'csv';
  atLabel: string;
  incidentId?: string;
  /** Escalated live incidents awaiting a human release/block decision. */
  incident?: Incident;
}

export interface AgentApplication {
  id: string;
  name: string;
  company: string;
  agentType: AgentType;
  description: string;
  tools: Tools;
  monthlyActions: number;
  maxTransaction: number;
  autonomy: Autonomy;
  humanApprovalThreshold: number;
  dataSensitivity: DataSensitivity;
  controls: Controls;
  safetyRules: string;
  limit: number;
  deductible: number;
  /** Enforceable runtime guardrails (customer-authored or recommended). */
  guardrails?: GuardrailRule[];
}

export interface RiskFactor {
  label: string;
  points: number;
  note: string;
}

export interface PremiumLine {
  label: string;
  amount: number;
  note: string;
}

/**
 * Editable pricing rates. Every number here is a *rate filing* input: the UI
 * edits it, validation clamps it to bounds, and only new quotes use it —
 * in-force policies keep the premium they were bound at.
 */
export type Role = 'claimant' | 'officer' | 'manager';

export const ROLE_LABELS: Record<Role, string> = {
  claimant: 'Claimant / Policyholder',
  officer: 'Claim Officer',
  manager: 'Manager',
};

export interface PricingConfig {
  /** MYR per 1 EUR base unit — all displayed money converts at this filing rate. */
  fxRateToMyr: number;
  /** Priced-to loss ratio used to gross up expected loss (0.62 = 62%). */
  targetLossRatio: number;
  volatilityLoad: number;
  volatilityLoadHighRisk: number;
  highRiskScoreThreshold: number;
  policyFee: number;
  minimumPremium: number;
  baseRatePer1000: Record<AgentType, number>;
  severityPct: Record<AgentType, number>;
  typeBasePoints: Record<AgentType, number>;
  toolSeverityAdd: { money: number; deleteData: number; codeExec: number; bulkEmail: number; email: number };
  controlPoints: Record<ControlKey, number>;
}

/** Hard underwriting guardrails: decline / refer thresholds and mandatory controls. */
export interface GuardrailsConfig {
  declineScore: number;
  referScore: number;
  fastTrackThreshold: number;
  smallClaimThreshold: number;
  maxPremiumAnnual: number;
  maxLimit: number;
  maxSingleTransaction: number;
  maxMonthlyActions: number;
  requireIdempotencyForMoney: boolean;
  requireDualApprovalForDelete: boolean;
  requireRollbackForDelete: boolean;
  referAutonomousMoneyOrDelete: boolean;
  /** Above this score the deductible must be at least minDeductibleHighRisk, else refer. */
  highRiskDeductibleScore: number;
  minDeductibleHighRisk: number;
}

export type GuardrailStatus = 'pass' | 'warn' | 'fail';
export type UnderwritingDecision = 'bind' | 'refer' | 'decline';

export interface GuardrailCheck {
  id: string;
  label: string;
  status: GuardrailStatus;
  detail: string;
}

export interface Quote {
  riskScore: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'E';
  factors: RiskFactor[];
  waterfall: PremiumLine[];
  premiumAnnual: number;
  premiumMonthly: number;
  expectedClaimsPerYear: number;
  avgSeverity: number;
  expectedLossAnnual: number;
  guardrailChecks: GuardrailCheck[];
  underwritingDecision: UnderwritingDecision;
}

export interface Policy {
  id: string;
  application: AgentApplication;
  quote: Quote;
  status: 'active' | 'suspended' | 'pending';
  inceptionDaysAgo: number;
  inceptionLabel: string;
}

export interface EvidenceItem {
  label: string;
  present: boolean;
}

export interface Incident {
  id: string;
  policyId: string | null;
  agentName: string;
  agentType: AgentType | 'uninsured';
  peril: string;
  perilLabel: string;
  toolUsed: keyof Tools | 'none' | 'undeclared-script';
  loss: number;
  outcome: 'fine' | 'failure' | 'blocked' | 'escalated';
  /** Runtime action payload used by the guardrail engine before execution. */
  amount?: number;
  recipient?: string;
  table?: string;
  hour?: number;
  containsPii?: boolean;
  containsSecret?: boolean;
  inboundText?: string;
  duplicateFingerprint?: boolean;
  approvedByHuman?: boolean;
  dualApproved?: boolean;
  idempotencyKey?: string;
  bypassGuardrails?: boolean;
  description: string;
  causeKey: string;
  evidence: EvidenceItem[];
  occurredLabel: string;
  source: 'seed' | 'live' | 'demo';
  /** Perils that are excluded / not covered, e.g. regulatory fines. */
  excluded?: boolean;
  /** Tool was not among the declared tools on the policy. */
  undeclaredTool?: boolean;
}

export interface TraceStep {
  rule: string;
  outcome: 'pass' | 'fail' | 'refer' | 'info';
  detail: string;
}

export type ClaimStatus = 'paid' | 'paid_partial' | 'denied' | 'referred';

export interface Claim {
  id: string;
  incidentId: string;
  policyId: string | null;
  agentName: string;
  agentType: string;
  perilLabel: string;
  toolUsed: string;
  loss: number;
  deductible: number;
  payout: number;
  status: ClaimStatus;
  decisionKind: 'auto' | 'fast-track' | 'human' | 'denied';
  reasonCode: string;
  reasonText: string;
  trace: TraceStep[];
  evidence: EvidenceItem[];
  reference: string;
  createdLabel: string;
  causeKey: string;
}

export interface PortfolioState {
  policies: Policy[];
  incidents: Incident[];
  claims: Claim[];
  capitalBuffer: number;
  incidentSeq: number;
  claimSeq: number;
  policySeq: number;
  /** Active rate filing — prices new quotes only; bound policies keep their premium. */
  pricing: PricingConfig;
  guardrails: GuardrailsConfig;
  guardrailEvents: GuardrailEvent[];
  guardrailSeq: number;
}

/**
 * Currency: amounts are stored in EUR-base units internally; every displayed
 * value converts to MYR at the filing FX rate (PricingConfig.fxRateToMyr).
 * App sets the live rate on each render via setFxRate. Loss ratios are
 * unaffected (numerator and denominator convert identically).
 */
let FX_RATE = 5.62;
export const setFxRate = (r: number) => { if (Number.isFinite(r) && r > 0) FX_RATE = r; };
export const getFxRate = () => FX_RATE;

// Reused formatter: toLocaleString builds a new one per call, which dominates large CSV runs.
const MYR_WHOLE = new Intl.NumberFormat('en-MY', { style: 'currency', currency: 'MYR', maximumFractionDigits: 0 });

export const eur = (n: number) => MYR_WHOLE.format(n * FX_RATE);

export const eurExact = (n: number) =>
  (n * FX_RATE).toLocaleString('en-MY', { style: 'currency', currency: 'MYR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Convert a user-entered MYR amount back into stored EUR-base units. */
export const myrToBase = (myr: number) => Math.round(myr / FX_RATE);
