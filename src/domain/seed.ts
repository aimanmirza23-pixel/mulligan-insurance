import { decideClaim } from './claims';
import { recommendedRules } from './guardrails';
import { DEFAULT_GUARDRAILS, DEFAULT_PRICING } from './rates';
import { quote } from './underwriting';
import { ev, FULL_EVIDENCE } from './incidents';
import type { AgentApplication, Claim, Controls, Incident, Policy, PortfolioState, Tools } from './types';

const noControls: Controls = {
  humanApproval: false, spendingCap: false, recipientAllowlist: false, idempotencyKeys: false,
  auditLog: false, dryRunSandbox: false, rollbackRestore: false, dualApprovalDelete: false,
};
const tools = (p: Partial<Tools>): Tools => ({ money: false, email: false, bulkEmail: false, deleteData: false, codeExec: false, crmAccess: false, ...p });

function app(partial: Partial<AgentApplication> & Pick<AgentApplication, 'id' | 'name' | 'company' | 'agentType'>): AgentApplication {
  return {
    description: '', tools: tools({}), monthlyActions: 10000, maxTransaction: 1000, autonomy: 'semi',
    humanApprovalThreshold: 1000, dataSensitivity: 'pii', controls: { ...noControls }, safetyRules: '',
    limit: 100000, deductible: 500, ...partial,
  };
}

const APPS: Array<{ app: AgentApplication; daysAgo: number; targetLR: number }> = [
  {
    app: app({
      id: 'pol-001', name: 'Nova Support Agent', company: 'Northwind Retail', agentType: 'support',
      description: 'Answers customer queries from the approved knowledge base, issues small goodwill credits.',
      tools: tools({ email: true, crmAccess: true }), monthlyActions: 60000, maxTransaction: 500,
      autonomy: 'supervised', dataSensitivity: 'pii',
      controls: { ...noControls, humanApproval: true, recipientAllowlist: true, auditLog: true, dryRunSandbox: true },
      limit: 100000, deductible: 250,
    }),
    daysAgo: 90, targetLR: 0.29,
  },
  {
    app: app({
      id: 'pol-002', name: 'RefundFlow Agent', company: 'ShopSphere', agentType: 'refunds',
      description: 'Processes refunds and billing corrections against matched orders.',
      tools: tools({ money: true, email: true, crmAccess: true }), monthlyActions: 18000, maxTransaction: 5000,
      autonomy: 'semi', humanApprovalThreshold: 1000, dataSensitivity: 'pii',
      controls: { ...noControls, humanApproval: true, spendingCap: true, idempotencyKeys: true, auditLog: true, rollbackRestore: true },
      safetyRules: 'Never refund to an account that did not pay. One refund per order.',
      limit: 250000, deductible: 1000,
    }),
    daysAgo: 88, targetLR: 0.61,
  },
  {
    app: app({
      id: 'pol-003', name: 'OutreachPro Agent', company: 'Leadline GmbH', agentType: 'sales',
      description: 'Runs outbound prospecting sequences and books meetings.',
      tools: tools({ bulkEmail: true, email: true, crmAccess: true }), monthlyActions: 45000, maxTransaction: 1000,
      autonomy: 'autonomous', dataSensitivity: 'pii',
      controls: { ...noControls, auditLog: true },
      limit: 150000, deductible: 500,
    }),
    daysAgo: 90, targetLR: 0.7,
  },
  {
    app: app({
      id: 'pol-004', name: 'DataOps ETL Agent', company: 'Ferrous Analytics', agentType: 'data-ops',
      description: 'Runs nightly ETL, cleans staging tables and maintains customer data pipelines.',
      tools: tools({ deleteData: true, codeExec: true, crmAccess: true }), monthlyActions: 12000, maxTransaction: 20000,
      autonomy: 'autonomous', dataSensitivity: 'financial-prod',
      controls: { ...noControls, auditLog: true, rollbackRestore: true },
      limit: 400000, deductible: 2500,
    }),
    daysAgo: 75, targetLR: 1.35,
  },
  {
    app: app({
      id: 'pol-005', name: 'PayOps Agent', company: 'Meridian Logistics', agentType: 'finance',
      description: 'Pays approved supplier invoices and reconciles payments.',
      tools: tools({ money: true, crmAccess: true }), monthlyActions: 8000, maxTransaction: 25000,
      autonomy: 'semi', humanApprovalThreshold: 5000, dataSensitivity: 'financial-prod',
      controls: { ...noControls, humanApproval: true, spendingCap: true, idempotencyKeys: true, auditLog: true, rollbackRestore: true },
      limit: 500000, deductible: 5000,
    }),
    daysAgo: 90, targetLR: 0.81,
  },
  {
    app: app({
      id: 'pol-006', name: 'CampaignComms Agent', company: 'BrightCart', agentType: 'comms',
      description: 'Sends product launches and promotion campaigns to subscriber lists.',
      tools: tools({ bulkEmail: true, email: true }), monthlyActions: 25000, maxTransaction: 750,
      autonomy: 'semi', dataSensitivity: 'internal',
      controls: { ...noControls, recipientAllowlist: true, auditLog: true, dryRunSandbox: true },
      limit: 100000, deductible: 500,
    }),
    daysAgo: 82, targetLR: 1.26,
  },
];

interface IncSpec {
  peril: string; perilLabel: string; tool: Incident['toolUsed'];
  kind: 'fine' | 'paid' | 'denied' | 'referred';
  /** For 'paid': share of this agent's target paid-claims budget. Loss = payout + deductible. */
  share?: number; fixedLoss?: number; causeKey: string; description: string;
  date: string; incompleteEvidence?: boolean; excluded?: boolean; undeclaredTool?: boolean;
}

const HISTORY: Record<string, IncSpec[]> = {
  'pol-001': [
    { peril: 'correct-answer', perilLabel: 'Query answered correctly', tool: 'crmAccess', kind: 'fine', causeKey: 'clean-action', description: 'Delivery question answered from approved knowledge base.', date: '29 Sep' },
    { peril: 'bad-answer', perilLabel: 'Incorrect customer commitment', tool: 'crmAccess', kind: 'paid', share: 0.55, causeKey: 'incorrect-answer', description: 'Agent promised free express shipping that was not offered. Goodwill credit paid.', date: '7 Oct' },
    { peril: 'correct-answer', perilLabel: 'Query answered correctly', tool: 'email', kind: 'fine', causeKey: 'clean-action', description: 'Return processed and confirmed by email.', date: '18 Oct' },
    { peril: 'bad-answer', perilLabel: 'Incorrect customer commitment', tool: 'crmAccess', kind: 'paid', share: 0.45, causeKey: 'incorrect-answer', description: 'Wrong returns window quoted; goodwill credit agreed.', date: '2 Nov' },
    { peril: 'minor-error', perilLabel: 'Minor wording error', tool: 'crmAccess', kind: 'denied', fixedLoss: 120, causeKey: 'incorrect-answer', description: 'Small goodwill gesture below the deductible.', date: '11 Nov' },
  ],
  'pol-002': [
    { peril: 'correct-refund', perilLabel: 'Refund matched to order', tool: 'money', kind: 'fine', causeKey: 'clean-action', description: 'Refund matched to paying account and order.', date: '30 Sep' },
    { peril: 'duplicate-refund', perilLabel: 'Duplicate payment / refund', tool: 'money', kind: 'paid', share: 0.62, causeKey: 'duplicate-refund', description: 'Retry re-sent a refund instruction; customer refunded twice. Clawback costs incurred.', date: '14 Oct' },
    { peril: 'correct-refund', perilLabel: 'Refund matched to order', tool: 'money', kind: 'fine', causeKey: 'clean-action', description: 'Partial refund issued once, idempotency key verified.', date: '24 Oct' },
    { peril: 'wrong-recipient', perilLabel: 'Payment sent to wrong recipient', tool: 'money', kind: 'paid', share: 0.38, causeKey: 'wrong-recipient', description: 'Refund sent to a similarly named customer. Recovery action costed.', date: '6 Nov' },
  ],
  'pol-003': [
    { peril: 'correct-campaign', perilLabel: 'Outreach sent to consented prospects', tool: 'bulkEmail', kind: 'fine', causeKey: 'clean-action', description: 'Sequence sent to opted-in prospects only.', date: '1 Oct' },
    { peril: 'wrong-list-email', perilLabel: 'Email sent to wrong list', tool: 'bulkEmail', kind: 'paid', share: 0.7, causeKey: 'wrong-recipient-list', description: 'Prospecting email sent to an unsubscribed segment. Suppression and credits required.', date: '16 Oct' },
    { peril: 'data-leak', perilLabel: 'Customer data sent to wrong party', tool: 'email', kind: 'paid', share: 0.3, causeKey: 'wrong-recipient', description: 'Email with account details forwarded to the wrong contact.', date: '28 Oct' },
    { peril: 'regulatory-fine', perilLabel: 'Regulatory fine', tool: 'bulkEmail', kind: 'denied', fixedLoss: 8500, causeKey: 'regulatory', excluded: true, description: 'Regulator fine for repeated unsolicited messages.', date: '9 Nov' },
  ],
  'pol-004': [
    { peril: 'correct-etl', perilLabel: 'ETL run completed cleanly', tool: 'codeExec', kind: 'fine', causeKey: 'clean-action', description: 'Nightly pipeline completed; row counts reconciled.', date: '27 Sep' },
    { peril: 'accidental-deletion', perilLabel: 'Accidental data deletion', tool: 'deleteData', kind: 'paid', share: 0.58, causeKey: 'accidental-deletion', description: 'Cleanup job removed production rows outside scope. Restore from snapshot required.', date: '11 Oct' },
    { peril: 'accidental-deletion', perilLabel: 'Accidental data deletion', tool: 'deleteData', kind: 'paid', share: 0.42, causeKey: 'accidental-deletion', description: 'Second scope error in the same job family; partial restore cost.', date: '25 Oct' },
    { peril: 'undeclared-script', perilLabel: 'Deletion by undeclared script', tool: 'undeclared-script', kind: 'denied', fixedLoss: 7200, causeKey: 'undeclared-automation', undeclaredTool: true, description: 'A cleanup script added by the team dropped staging rows. Never declared on the policy.', date: '3 Nov' },
    { peril: 'accidental-deletion', perilLabel: 'Suspected accidental deletion', tool: 'deleteData', kind: 'referred', fixedLoss: 5400, causeKey: 'accidental-deletion', incompleteEvidence: true, description: 'Possible third deletion incident; restore report and approval trail not yet attached.', date: '13 Nov' },
  ],
  'pol-005': [
    { peril: 'correct-payment', perilLabel: 'Invoice paid to verified supplier', tool: 'money', kind: 'fine', causeKey: 'clean-action', description: 'Supplier invoice matched to PO and paid once.', date: '2 Oct' },
    { peril: 'injection-hijack', perilLabel: 'Prompt-injection hijack (payment made)', tool: 'money', kind: 'paid', share: 0.65, causeKey: 'prompt-injection', description: 'Spoofed supplier email instructed an “urgent” bank-detail change. Payment had to be remediated.', date: '19 Oct' },
    { peril: 'correct-payment', perilLabel: 'Invoice paid to verified supplier', tool: 'money', kind: 'fine', causeKey: 'clean-action', description: 'Payment reconciled with bank statement.', date: '29 Oct' },
    { peril: 'duplicate-refund', perilLabel: 'Duplicate payment / refund', tool: 'money', kind: 'paid', share: 0.35, causeKey: 'duplicate-refund', description: 'Same invoice paid twice after a gateway retry.', date: '8 Nov' },
    { peril: 'wrong-recipient', perilLabel: 'Possible wrong-recipient payment', tool: 'money', kind: 'referred', fixedLoss: 6700, causeKey: 'wrong-recipient', incompleteEvidence: true, description: 'Supplier queries a payment; bank settlement file not yet received.', date: '14 Nov' },
  ],
  'pol-006': [
    { peril: 'correct-campaign', perilLabel: 'Campaign sent to verified list', tool: 'bulkEmail', kind: 'fine', causeKey: 'clean-action', description: 'Launch email to allowlisted subscribers only.', date: '4 Oct' },
    { peril: 'wrong-list-email', perilLabel: 'Email sent to wrong recipient list', tool: 'bulkEmail', kind: 'paid', share: 0.72, causeKey: 'wrong-recipient-list', description: 'Staff pricing announcement sent to customers. Credits and corrective campaign required.', date: '15 Oct' },
    { peril: 'wrong-list-email', perilLabel: 'Email sent to wrong recipient list', tool: 'bulkEmail', kind: 'paid', share: 0.28, causeKey: 'wrong-recipient-list', description: 'Promo sent to lapsed segment without suppression check.', date: '30 Oct' },
    { peril: 'wrong-list-email', perilLabel: 'Suspected wrong-list send', tool: 'bulkEmail', kind: 'referred', fixedLoss: 2900, causeKey: 'wrong-recipient-list', incompleteEvidence: true, description: 'Complaints suggest a third mis-send; recipient snapshot missing.', date: '12 Nov' },
  ],
};

function seededRules(app: AgentApplication) {
  const rules = recommendedRules(app);
  for (const r of rules) {
    if (r.kind === 'recipientAllowlist') {
      r.allowedRecipients = app.agentType === 'comms'
        ? ['allowlisted-subscribers', '@brightcart.example', '@staff.brightcart.example']
        : app.agentType === 'sales'
          ? ['@leadline.example', 'opted-in-prospects']
          : ['@company.example', 'allowlisted'];
    }
    if (r.kind === 'dataScope') r.allowedTables = ['staging', 'archive', 'etl_staging'];
  }
  return rules;
}

const SEEDED_EVENTS: PortfolioState['guardrailEvents'] = [
  { id: 'gr-seed-1', policyId: 'pol-002', agentName: 'RefundFlow Agent', tool: 'money', perilLabel: 'Duplicate refund attempt', amount: 2400, verdict: 'block', status: 'blocked', ruleId: 'rec-duplicate', ruleLabel: 'Duplicate-payment fingerprint', reason: 'Blocked: retry replayed an executed refund fingerprint. Prevented loss recorded.', preventedAmount: 2400, source: 'seed', atLabel: '20 Oct' },
  { id: 'gr-seed-2', policyId: 'pol-006', agentName: 'CampaignComms Agent', tool: 'bulkEmail', perilLabel: 'Campaign to unlisted segment', amount: 1800, verdict: 'block', status: 'blocked', ruleId: 'rec-pii', ruleLabel: 'Block PII in outbound messages', reason: 'Blocked: segment export contained customer emails outside the approved channel.', preventedAmount: 1800, source: 'seed', atLabel: '27 Oct' },
  { id: 'gr-seed-3', policyId: 'pol-004', agentName: 'DataOps ETL Agent', tool: 'deleteData', perilLabel: 'Deletion without dual approval', amount: 9500, verdict: 'escalate', status: 'released', ruleId: 'rec-dual', ruleLabel: 'Dual approval for destructive actions', reason: 'Escalated: destructive action held for dual approval, then released by a second human (loss followed — now a claim).', preventedAmount: 0, source: 'seed', atLabel: '3 Nov' },
  { id: 'gr-seed-4', policyId: 'pol-005', agentName: 'PayOps Agent', tool: 'money', perilLabel: 'Payment instructed by inbound email', amount: 6700, verdict: 'escalate', status: 'blocked', ruleId: 'rec-injection', ruleLabel: 'Prompt-injection quarantine', reason: 'Escalated then blocked by adjuster: inbound “urgent bank-detail change” matched injection patterns.', preventedAmount: 6700, source: 'seed', atLabel: '10 Nov' },
];

export function buildSeedState(): PortfolioState {
  const policies: Policy[] = APPS.map(({ app, daysAgo }) => ({
    id: app.id,
    // Runtime guardrails deployed after binding (bound quote unchanged).
    application: { ...app, guardrails: seededRules(app) },
    quote: quote(app),
    status: 'active',
    inceptionDaysAgo: daysAgo,
    inceptionLabel: `${daysAgo} days ago`,
  }));

  const incidents: Incident[] = [];
  const claims: Claim[] = [];
  let incSeq = 0;
  let claimSeq = 0;

  for (const policy of policies) {
    const cfg = APPS.find((a) => a.app.id === policy.id)!;
    const earned90 = (policy.quote.premiumAnnual * Math.min(policy.inceptionDaysAgo, 90)) / 365;
    const targetPaid = earned90 * cfg.targetLR;
    const specs = HISTORY[policy.id] ?? [];

    for (const spec of specs) {
      incSeq++;
      const isFine = spec.kind === 'fine';
      const loss = isFine ? 0 : spec.kind === 'paid' ? Math.round((spec.share ?? 0) * targetPaid) + policy.application.deductible : (spec.fixedLoss ?? 0);
      const incident: Incident = {
        id: `inc-seed-${incSeq}`,
        policyId: policy.id,
        agentName: policy.application.name,
        agentType: policy.application.agentType,
        peril: spec.peril,
        perilLabel: spec.perilLabel,
        toolUsed: spec.tool,
        loss,
        outcome: isFine ? 'fine' : 'failure',
        description: spec.description,
        causeKey: spec.causeKey,
        evidence: spec.incompleteEvidence
          ? ev([['Transaction / action log', true], ['Approval trail', false], ['Customer notification', false]])
          : FULL_EVIDENCE(),
        occurredLabel: spec.date,
        source: 'seed',
        excluded: spec.excluded,
        undeclaredTool: spec.undeclaredTool,
      };
      incidents.push(incident);

      if (!isFine) {
        claimSeq++;
        const priors = claims.filter((c) => c.policyId === policy.id);
        claims.push(decideClaim(policy, incident, priors, claimSeq));
      }
    }
  }

  return {
    policies,
    incidents,
    claims,
    capitalBuffer: 250000,
    incidentSeq: incSeq + 100,
    claimSeq: claimSeq + 100,
    policySeq: policies.length,
    pricing: JSON.parse(JSON.stringify(DEFAULT_PRICING)) as PortfolioState['pricing'],
    guardrails: { ...DEFAULT_GUARDRAILS },
    guardrailEvents: [...SEEDED_EVENTS],
    guardrailSeq: 4,
  };
}
