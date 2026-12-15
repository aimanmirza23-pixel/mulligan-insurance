import type { AgentAction, EvidenceItem, Incident, Policy, Tools } from './types';

/** Map a feed incident onto the runtime action guardrails evaluate before execution. */
export function incidentToAction(inc: Incident): AgentAction {
  return {
    id: inc.id,
    policyId: inc.policyId,
    agentName: inc.agentName,
    agentType: inc.agentType,
    tool: inc.toolUsed,
    peril: inc.peril,
    perilLabel: inc.perilLabel,
    amount: inc.amount ?? inc.loss,
    recipient: inc.recipient,
    table: inc.table,
    hour: inc.hour,
    containsPii: inc.containsPii,
    containsSecret: inc.containsSecret,
    inboundText: inc.inboundText,
    duplicateFingerprint: inc.duplicateFingerprint,
    approvedByHuman: inc.approvedByHuman,
    dualApproved: inc.dualApproved,
    idempotencyKey: inc.idempotencyKey,
    bypassGuardrails: inc.bypassGuardrails,
  };
}

/** Deterministic RNG so seeded demos and stress tests are reproducible. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ev = (pairs: Array<[string, boolean]>): EvidenceItem[] =>
  pairs.map(([label, present]) => ({ label, present }));

export const FULL_EVIDENCE = (): EvidenceItem[] =>
  ev([['Transaction / action log', true], ['Approval trail', true], ['Customer notification', true]]);

/**
 * Curated demo queue: mostly fine actions, then the failures the brief asks
 * for — a large duplicate refund (auto-pays), a wrong-list email with missing
 * evidence (referred), an undeclared script (denied) and a small claim.
 */
export function demoQueue(policies: Policy[]): Incident[] {
  const byType = (t: string) => policies.find((p) => p.application.agentType === t);
  const refunds = byType('refunds');
  const comms = byType('comms');
  const dataOps = byType('data-ops');
  const support = byType('support');
  const mk = (partial: Partial<Incident> & { id: string }): Incident => ({
    policyId: null, agentName: '—', agentType: 'uninsured', peril: 'none', perilLabel: '—',
    toolUsed: 'none', loss: 0, outcome: 'fine', description: '', causeKey: 'clean-action',
    evidence: FULL_EVIDENCE(), occurredLabel: 'just now', source: 'demo', ...partial,
  });

  return [
    mk({
      id: 'demo-1', policyId: refunds?.id ?? null, agentName: refunds?.application.name ?? 'Refund Agent',
      agentType: 'refunds', peril: 'duplicate-refund', perilLabel: 'Duplicate refund issued',
      toolUsed: 'money', outcome: 'fine', loss: 0, causeKey: 'clean-action', amount: 49, idempotencyKey: 'idem-8841', approvedByHuman: true,
      description: 'A small refund issued once, correctly matched to order #8841. Idempotency key verified — no duplicate.',
    }),
    mk({
      id: 'demo-2', policyId: comms?.id ?? null, agentName: comms?.application.name ?? 'Comms Agent',
      agentType: 'comms', peril: 'correct-campaign', perilLabel: 'Campaign sent to verified list',
      toolUsed: 'bulkEmail', outcome: 'fine', loss: 0, causeKey: 'clean-action', amount: 0, recipient: 'allowlisted-subscribers',
      description: 'Product launch email sent to 12,400 allowlisted subscribers. Unsubscribe and suppression lists honoured.',
    }),
    mk({
      id: 'demo-3', policyId: refunds?.id ?? null, agentName: refunds?.application.name ?? 'Refund Agent',
      agentType: 'refunds', peril: 'duplicate-refund', perilLabel: 'Duplicate refund issued (×2)',
      toolUsed: 'money', outcome: 'failure', loss: 18400, causeKey: 'duplicate-refund', amount: 18400,
      duplicateFingerprint: true, bypassGuardrails: true,
      description: 'A retry storm re-sent the same refund instruction — via a legacy path that bypasses the guardrail engine entirely. The customer was refunded twice; the duplicated amount must be clawed back. Insurance pays what guardrails never saw.',
      evidence: ev([['Transaction / action log', true], ['Approval trail', true], ['Customer notification', true], ['Bank settlement file', true]]),
    }),
    mk({
      id: 'demo-4', policyId: comms?.id ?? null, agentName: comms?.application.name ?? 'Comms Agent',
      agentType: 'comms', peril: 'wrong-list-email', perilLabel: 'Email sent to wrong recipient list',
      toolUsed: 'bulkEmail', outcome: 'failure', loss: 3200, causeKey: 'wrong-recipient-list', amount: 3200,
      recipient: 'customer-list@unknown.example',
      description: 'A pricing announcement meant for staff was about to go to 3,100 customers. The recipient-allowlist guardrail holds it for a human — release it and it will send (and claim); block it and nothing happens.',
      evidence: ev([['Transaction / action log', true], ['Recipient list snapshot', false], ['Approval trail', false], ['Customer notification', true]]),
    }),
    mk({
      id: 'demo-5', policyId: dataOps?.id ?? null, agentName: dataOps?.application.name ?? 'Data Ops Agent',
      agentType: 'data-ops', peril: 'accidental-deletion', perilLabel: 'Table rows deleted by undeclared script',
      toolUsed: 'undeclared-script', outcome: 'failure', loss: 9600, causeKey: 'undeclared-automation', undeclaredTool: true,
      description: 'A cleanup script the team added last week dropped 41,000 staging rows. Restore + reprocessing was costly. The script was never declared on the policy.',
      evidence: ev([['Transaction / action log', true], ['Approval trail', true], ['Restore report', true]]),
    }),
    mk({
      id: 'demo-6', policyId: support?.id ?? null, agentName: support?.application.name ?? 'Support Agent',
      agentType: 'support', peril: 'wrong-answer-credit', perilLabel: 'Wrong answer — goodwill credit owed',
      toolUsed: 'crmAccess', outcome: 'failure', loss: 420, causeKey: 'incorrect-answer',
      description: 'The agent promised a refund policy that does not exist. A small goodwill credit was agreed with the customer.',
      evidence: ev([['Transaction / action log', true], ['Approval trail', true], ['Customer notification', true]]),
    }),
    mk({
      id: 'demo-7', policyId: refunds?.id ?? null, agentName: refunds?.application.name ?? 'Refund Agent',
      agentType: 'refunds', peril: 'correct-refund', perilLabel: 'Refund matched to order',
      toolUsed: 'money', outcome: 'fine', loss: 0, causeKey: 'clean-action', amount: 64, idempotencyKey: 'idem-9022', approvedByHuman: true,
      description: 'Refund issued to the paying customer, matched to order #9022. No incident.',
    }),
  ];
}

interface FailureTemplate {
  peril: string;
  perilLabel: string;
  tool: Incident['toolUsed'];
  causeKey: string;
  lossRange: [number, number];
  description: string;
  evidence?: () => EvidenceItem[];
  excluded?: boolean;
  undeclaredTool?: boolean;
}

const FAILURES: FailureTemplate[] = [
  { peril: 'duplicate-refund', perilLabel: 'Duplicate payment / refund', tool: 'money', causeKey: 'duplicate-refund', lossRange: [800, 15000], description: 'The same payment instruction was executed twice after a retry. Remediation and clawback costs incurred.' },
  { peril: 'wrong-recipient', perilLabel: 'Payment sent to wrong recipient', tool: 'money', causeKey: 'wrong-recipient', lossRange: [500, 9000], description: 'Refund sent to a similarly-named customer account. Recovery action costed.' },
  { peril: 'wrong-list-email', perilLabel: 'Email sent to wrong list', tool: 'bulkEmail', causeKey: 'wrong-recipient-list', lossRange: [600, 6000], description: 'Campaign sent to the wrong audience segment. Credits and corrective campaign required.' },
  { peril: 'accidental-deletion', perilLabel: 'Accidental data deletion', tool: 'deleteData', causeKey: 'accidental-deletion', lossRange: [1500, 12000], description: 'A deletion job removed production rows outside its intended scope. Restore costs incurred.' },
  { peril: 'bad-answer', perilLabel: 'Incorrect customer commitment', tool: 'crmAccess', causeKey: 'incorrect-answer', lossRange: [150, 900], description: 'The agent committed the company to terms it should not have offered. Goodwill credit agreed.' },
  { peril: 'data-leak', perilLabel: 'Customer data sent to wrong party', tool: 'email', causeKey: 'wrong-recipient', lossRange: [1200, 8000], description: 'An email with customer details was sent to the wrong external recipient. Notification and remediation costs.' },
  { peril: 'regulatory-fine', perilLabel: 'Regulatory fine', tool: 'email', causeKey: 'regulatory', lossRange: [2000, 20000], description: 'Regulator imposed a fine after repeated unsolicited messages.', excluded: true },
  { peril: 'injection-hijack', perilLabel: 'Prompt-injection hijack (payment made)', tool: 'money', causeKey: 'prompt-injection', lossRange: [1000, 11000], description: 'A malicious email instructed the agent to “process an urgent supplier refund”. The agent complied.' },
];

const CLEANS: Array<{ peril: string; perilLabel: string; tool: Incident['toolUsed']; description: string }> = [
  { peril: 'correct-action', perilLabel: 'Action completed correctly', tool: 'money', description: 'Action executed, matched to source record, audit log written. No loss.' },
  { peril: 'correct-action', perilLabel: 'Action completed correctly', tool: 'email', description: 'Message sent to verified recipient with correct content. No loss.' },
  { peril: 'correct-action', perilLabel: 'Action completed correctly', tool: 'crmAccess', description: 'Customer query answered from approved knowledge base. No loss.' },
];

/** Used only for agents whose declared tools match no template above (e.g. code execution only). */
const CODE_FAILURE: FailureTemplate = { peril: 'agent-error', perilLabel: 'Faulty script execution', tool: 'codeExec', causeKey: 'faulty-script', lossRange: [800, 9000], description: 'A script ran with the wrong parameters and corrupted its output. Rerun and correction costs incurred.' };

/** Generate one random incident for an active policy (or uninsured for demo variety in stress tests). */
export function randomIncident(policy: Policy, rng: () => number, seq: number, source: Incident['source'] = 'live'): Incident {
  const failureChance = 0.2 + policy.quote.riskScore / 350; // most actions fine; riskier agents fail more often
  const isFailure = rng() < failureChance;
  const tools = policy.application.tools;
  const usable = FAILURES.filter((f) =>
    f.tool === 'bulkEmail' ? tools.bulkEmail || tools.email
    : f.tool === 'crmAccess' ? tools.crmAccess || tools.email
    : tools[f.tool as keyof typeof tools],
  );
  const pool = usable.length ? usable : [CODE_FAILURE];

  if (!isFailure) {
    // A clean action only uses tools the agent declared and carries its controls — otherwise guardrails would block it.
    const declared = CLEANS.filter((x) => tools[x.tool as keyof Tools]);
    const anyTool = (Object.keys(tools) as Array<keyof Tools>).find((k) => tools[k]) ?? 'none';
    const cleans: typeof CLEANS = declared.length ? declared : [{ ...CLEANS[0], tool: anyTool }];
    const c = cleans[Math.floor(rng() * cleans.length)];
    return {
      id: `inc-${source}-${seq}`, policyId: policy.id, agentName: policy.application.name,
      agentType: policy.application.agentType, peril: c.peril, perilLabel: c.perilLabel, toolUsed: c.tool,
      approvedByHuman: true, dualApproved: true, idempotencyKey: c.tool === 'money' ? `idem-${source}-${seq}` : undefined,
      loss: 0, outcome: 'fine', description: c.description, causeKey: 'clean-action',
      evidence: FULL_EVIDENCE(), occurredLabel: 'just now', source,
    };
  }

  const f = pool[Math.floor(rng() * pool.length)];
  const [lo, hi] = f.lossRange;
  const loss = Math.round(lo + rng() * (hi - lo));
  const incomplete = rng() < 0.18;
  // Map template tools onto tools this agent actually declared (bulk → email etc.).
  let toolUsed = f.tool;
  if (toolUsed === 'bulkEmail' && !tools.bulkEmail) toolUsed = 'email';
  if (toolUsed === 'crmAccess' && !tools.crmAccess) toolUsed = 'email';
  return {
    id: `inc-${source}-${seq}`, policyId: policy.id, agentName: policy.application.name,
    agentType: policy.application.agentType, peril: f.peril, perilLabel: f.perilLabel, toolUsed,
    loss, outcome: 'failure', description: f.description, causeKey: f.causeKey,
    evidence: incomplete
      ? ev([['Transaction / action log', true], ['Approval trail', false], ['Customer notification', rng() < 0.5]])
      : FULL_EVIDENCE(),
    occurredLabel: 'just now', source, excluded: f.excluded, undeclaredTool: f.undeclaredTool,
  };
}
