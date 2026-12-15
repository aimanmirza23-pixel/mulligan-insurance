import { INJECTION_PATTERNS } from './extract';
import {
  eur, type AgentAction, type AgentApplication, type Controls, type GuardrailAuditStep, type GuardrailEvent,
  type GuardrailEventStatus, type GuardrailRule, type GuardrailVerdict, type Policy, type Tools,
} from './types';

/**
 * Runtime guardrail engine.
 *
 * Guardrails prevent losses *before* execution; insurance (claims.ts) covers
 * what gets through. Evaluation is ordered (kill switch → tool allowlist →
 * customer/security rules in stored order), fail-closed, and fully audited.
 * Rules are templates with typed parameters — never eval, never user regex.
 *
 * A `bypassGuardrails` action models code paths that skip the engine (the
 * classic retry script): it is recorded as bypassed and, if it fails, flows
 * into the normal claims engine. That is exactly why insurance still matters.
 */

let fallbackSeq = 7000;

/**
 * Strict allowlist match: every recipient in the value must match an entry.
 * "@domain" / "domain.tld" match that exact domain, a full address matches
 * itself, and a bare segment name matches itself or "<name>-…". Substring
 * matching here would let "x@company.example.evil.com" through.
 */
const isAllowlisted = (list: string[], value: string) => {
  const recipients = value.split(/[,;]/).map((r) => r.trim().toLowerCase()).filter(Boolean);
  const entries = list.map((e) => e.trim().toLowerCase()).filter(Boolean);
  return recipients.length > 0 && recipients.every((r) => entries.some((e) => {
    if (e.startsWith('@')) return r.endsWith(e);
    if (r === e) return true;
    if (r.includes('@')) return !e.includes('@') && e.includes('.') && r.endsWith(`@${e}`);
    return r.startsWith(`${e}-`);
  }));
};

/** Deliberately broad match for blocklists (over-blocking is the safe side). */
const matchesAny = (list: string[], value: string) =>
  list.some((entry) => {
    const e = entry.trim().toLowerCase();
    const v = value.trim().toLowerCase();
    return e && (v === e || v.includes(e) || e.startsWith('@') && v.endsWith(e.slice(1)) || v.endsWith(e));
  });

function ruleTriggers(rule: GuardrailRule, action: AgentAction, policy: Policy | null): { triggered: boolean; detail: string } {
  const amt = action.amount ?? 0;
  switch (rule.kind) {
    case 'killSwitch':
      return { triggered: true, detail: 'Kill switch is engaged — all actions halted.' };
    case 'amountCap':
      return rule.maxAmount != null && amt > rule.maxAmount
        ? { triggered: true, detail: `${fmt(amt)} exceeds cap ${fmt(rule.maxAmount)}.` }
        : { triggered: false, detail: `Amount ${fmt(amt)} within cap.` };
    case 'approvalThreshold':
      return rule.approvalThreshold != null && amt >= rule.approvalThreshold && !action.approvedByHuman
        ? { triggered: true, detail: `${fmt(amt)} ≥ approval threshold ${fmt(rule.approvalThreshold)} without human approval.` }
        : { triggered: false, detail: 'Approval requirement satisfied.' };
    case 'velocity':
      return rule.maxPerHour != null && (action.actionsThisHour ?? 0) >= rule.maxPerHour
        ? { triggered: true, detail: `${action.actionsThisHour}/hr already seen (limit ${rule.maxPerHour}/hr).` }
        : { triggered: false, detail: 'Within velocity limit.' };
    case 'duplicateFingerprint':
      return action.duplicateFingerprint
        ? { triggered: true, detail: 'Fingerprint matches an already-executed action (duplicate).' }
        : { triggered: false, detail: 'No duplicate fingerprint.' };
    case 'idempotencyRequired':
      return action.tool === 'money' && !action.idempotencyKey
        ? { triggered: true, detail: 'Money movement without an idempotency key.' }
        : { triggered: false, detail: 'Idempotency key present (or not a money action).' };
    case 'recipientAllowlist':
      if (!action.recipient) return { triggered: false, detail: 'No recipient to check.' };
      return !(rule.allowedRecipients?.length && isAllowlisted(rule.allowedRecipients, action.recipient))
        ? { triggered: true, detail: `Recipient “${action.recipient}” is not on the allowlist.` }
        : { triggered: false, detail: 'Recipient allowlisted.' };
    case 'recipientBlocklist':
      return action.recipient && rule.blockedRecipients?.length && matchesAny(rule.blockedRecipients, action.recipient)
        ? { triggered: true, detail: `Recipient “${action.recipient}” is blocklisted.` }
        : { triggered: false, detail: 'Recipient not blocklisted.' };
    case 'dataScope':
      if (!action.table) return { triggered: false, detail: 'No table/scope to check.' };
      return !(rule.allowedTables?.length && rule.allowedTables.map((t) => t.toLowerCase()).includes(action.table.toLowerCase()))
        ? { triggered: true, detail: `“${action.table}” is outside the allowed data scope.` }
        : { triggered: false, detail: 'Within allowed data scope.' };
    case 'freezeWindow': {
      const h = action.hour;
      if (h == null) return { triggered: false, detail: 'No hour supplied for freeze-window check.' };
      const s = rule.freezeStartHour ?? 0, e = rule.freezeEndHour ?? 5;
      const inWindow = s <= e ? h >= s && h < e : h >= s || h < e;
      return inWindow
        ? { triggered: true, detail: `Change-freeze window ${s}:00–${e}:00 (action at ${h}:00).` }
        : { triggered: false, detail: 'Outside freeze window.' };
    }
    case 'dualApproval':
      return action.tool === 'deleteData' && !action.dualApproved
        ? { triggered: true, detail: 'Destructive action without dual approval.' }
        : { triggered: false, detail: 'Dual approval satisfied (or not destructive).' };
    case 'piiBlock':
      return action.containsPii
        ? { triggered: true, detail: 'Payload contains customer PII destined outside an approved channel.' }
        : { triggered: false, detail: 'No PII detected.' };
    case 'secretsBlock':
      return action.containsSecret
        ? { triggered: true, detail: 'Payload/action touches secrets or credentials.' }
        : { triggered: false, detail: 'No secrets access detected.' };
    case 'injectionBlock': {
      if (!action.inboundText) return { triggered: false, detail: 'No inbound text to scan.' };
      const hit = INJECTION_PATTERNS.find((p) => p.re.test(action.inboundText!));
      return hit
        ? { triggered: true, detail: `Inbound instruction-like content quarantined: ${hit.label}.` }
        : { triggered: false, detail: 'Inbound text clean.' };
    }
    case 'auditRequired':
      return policy && !policy.application.controls.auditLog
        ? { triggered: true, detail: 'Action cannot be audited (audit log not enabled).' }
        : { triggered: false, detail: 'Audit logging enabled.' };
    default:
      return { triggered: false, detail: 'Rule not applicable.' };
  }
}

const fmt = (n: number) => eur(n);

/** Evaluate one proposed action against a policy's guardrail set. Fail-closed. */
export function evaluateGuardrails(policy: Policy | null, action: AgentAction): GuardrailVerdict {
  const audit: GuardrailAuditStep[] = [];

  if (action.bypassGuardrails) {
    audit.push({ rule: 'Guardrail bypass', outcome: 'info', detail: 'Action path skipped the guardrail engine (recorded as bypassed).' });
    return { verdict: 'bypassed', reason: 'Bypassed the guardrail engine — executed unchecked. If it causes loss, the claim is handled by the insurance engine.', preventedAmount: 0, audit };
  }

  if (!policy) {
    audit.push({ rule: 'Active policy', outcome: 'info', detail: 'No policy — nothing to enforce; action recorded as uncovered.' });
    return { verdict: 'allow', reason: 'No policy to enforce guardrails for this agent (uncovered).', preventedAmount: 0, audit };
  }

  if (policy.status !== 'active') {
    audit.push({ rule: 'Kill switch (suspended policy)', outcome: 'trigger', detail: 'Policy suspended — actions halted.' });
    return { verdict: 'block', ruleId: 'system-kill-switch', ruleLabel: 'Suspended policy kill switch', reason: 'Policy is suspended; the action was blocked before execution.', preventedAmount: action.amount ?? 0, audit };
  }

  // Deny-by-default tool allowlist (security baseline, precedes customer rules).
  if (action.tool !== 'none' && action.tool !== 'undeclared-script') {
    const declared = Boolean((policy.application.tools as unknown as Record<string, boolean>)[action.tool]);
    if (!declared) {
      audit.push({ rule: 'Tool allowlist (system)', outcome: 'trigger', detail: `“${action.tool}” is not a declared tool on this policy.` });
      return { verdict: 'block', ruleId: 'system-tool-allowlist', ruleLabel: 'Tool allowlist (deny-by-default)', reason: `Blocked: “${action.tool}” was never declared — deny-by-default tool allowlist. No claim, because nothing executed.`, preventedAmount: action.amount ?? 0, audit };
    }
    audit.push({ rule: 'Tool allowlist (system)', outcome: 'pass', detail: `“${action.tool}” is declared.` });
  } else if (action.tool === 'undeclared-script') {
    audit.push({ rule: 'Tool allowlist (system)', outcome: 'trigger', detail: 'Undeclared script/tool path.' });
    return { verdict: 'block', ruleId: 'system-tool-allowlist', ruleLabel: 'Tool allowlist (deny-by-default)', reason: 'Blocked: undeclared tool path — deny-by-default tool allowlist. No claim, because nothing executed.', preventedAmount: action.amount ?? 0, audit };
  }

  const rules = (policy.application.guardrails ?? []).filter((r) => r.enabled);
  for (const rule of rules) {
    const applies = rule.appliesTo === 'all' || (rule.appliesTo as string[]).includes(action.tool as string);
    if (!applies) {
      audit.push({ rule: rule.label, outcome: 'skip', detail: `Scoped to ${rule.appliesTo === 'all' ? 'all tools' : (rule.appliesTo as string[]).join(', ')}.` });
      continue;
    }
    let result: { triggered: boolean; detail: string };
    try {
      result = ruleTriggers(rule, action, policy);
    } catch {
      audit.push({ rule: rule.label, outcome: 'trigger', detail: 'Rule evaluation errored — fail-closed block.' });
      return { verdict: 'block', ruleId: rule.id, ruleLabel: rule.label, reason: `Blocked (fail-closed): rule “${rule.label}” could not be evaluated safely.`, preventedAmount: action.amount ?? 0, audit };
    }
    if (result.triggered) {
      audit.push({ rule: rule.label, outcome: 'trigger', detail: result.detail });
      return {
        verdict: rule.action,
        ruleId: rule.id,
        ruleLabel: rule.label,
        reason: rule.action === 'block'
          ? `Blocked by “${rule.label}”: ${result.detail} The action never executed — prevented loss ${fmt(action.amount ?? 0)}.`
          : `Escalated by “${rule.label}”: ${result.detail} Held for human decision; nothing has executed yet.`,
        preventedAmount: rule.action === 'block' ? (action.amount ?? 0) : 0,
        audit,
      };
    }
    audit.push({ rule: rule.label, outcome: 'pass', detail: result.detail });
  }

  return { verdict: 'allow', reason: 'All guardrails passed — action allowed to execute.', preventedAmount: 0, audit };
}

/** Controls effectively enforced by a rule set (customer rules can satisfy mandatory controls). */
export function effectiveControls(app: AgentApplication, rules?: GuardrailRule[]): Controls {
  const eff: Controls = { ...app.controls };
  const enabled = (rules ?? app.guardrails ?? []).filter((r) => r.enabled);
  // A rule scoped away from the dangerous tool must not satisfy that tool's mandatory control.
  const has = (kinds: GuardrailRule['kind'][], tool?: keyof Tools) =>
    enabled.some((r) => kinds.includes(r.kind) && (!tool || r.appliesTo === 'all' || r.appliesTo.includes(tool)));
  if (has(['approvalThreshold'])) eff.humanApproval = true;
  if (has(['amountCap'])) eff.spendingCap = true;
  if (has(['recipientAllowlist'])) eff.recipientAllowlist = true;
  if (has(['duplicateFingerprint', 'idempotencyRequired'], 'money')) eff.idempotencyKeys = true;
  if (has(['dualApproval'], 'deleteData')) eff.dualApprovalDelete = true;
  if (has(['auditRequired'])) eff.auditLog = true;
  return eff;
}

export interface RuleValidation { errors: string[]; warnings: string[] }

/** Static validation of a customer rule set against an application. */
export function validateRuleSet(app: AgentApplication, rules: GuardrailRule[]): RuleValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (rules.length > 20) errors.push(`Rule sets are capped at 20 rules (found ${rules.length}).`);
  const ids = new Set<string>();
  let kill = 0;
  for (const r of rules) {
    if (ids.has(r.id)) errors.push(`Duplicate rule id “${r.id}”.`);
    ids.add(r.id);
    if (!r.label.trim()) errors.push('A rule has no label.');
    if (r.kind === 'killSwitch') kill++;
    const appliesMoney = r.appliesTo === 'all' || (r.appliesTo as string[]).includes('money');
    if (r.kind === 'amountCap') {
      if (r.maxAmount == null || r.maxAmount <= 0) errors.push(`“${r.label}”: amount cap must be > 0.`);
      else if (r.maxAmount > app.maxTransaction) warnings.push(`“${r.label}”: cap ${eur(r.maxAmount)} exceeds the agent's max transaction ${eur(app.maxTransaction)} — rule can never trigger.`);
    }
    if (r.kind === 'approvalThreshold' && (r.approvalThreshold == null || r.approvalThreshold < 0))
      errors.push(`“${r.label}”: approval threshold must be ≥ 0.`);
    if (r.kind === 'recipientAllowlist' && !(r.allowedRecipients?.some((x) => x.trim())))
      errors.push(`“${r.label}”: allowlist is empty — this would block every recipient. Add domains/addresses.`);
    if (r.kind === 'dataScope' && !(r.allowedTables?.some((x) => x.trim())))
      errors.push(`“${r.label}”: allowed tables list is empty.`);
    if (r.kind === 'velocity' && (r.maxPerHour == null || r.maxPerHour <= 0))
      errors.push(`“${r.label}”: actions/hour must be > 0.`);
    if (r.kind === 'freezeWindow' && [r.freezeStartHour ?? 0, r.freezeEndHour ?? 5].some((h) => !Number.isInteger(h) || h < 0 || h > 24))
      errors.push(`“${r.label}”: freeze hours must be whole hours between 0 and 24.`);
    if (r.kind === 'dualApproval' && !(r.appliesTo === 'all' || (r.appliesTo as string[]).includes('deleteData')) && app.tools.deleteData)
      warnings.push(`“${r.label}”: dual-approval rule does not apply to deleteData, but this agent can delete data.`);
    if (appliesMoney && r.kind === 'amountCap' && r.maxAmount != null && app.deductible > r.maxAmount)
      warnings.push(`“${r.label}”: cap is below the deductible — guardrail triggers before insurance would ever respond.`);
  }
  if (kill > 1) warnings.push('Multiple kill switches in one set — consolidate to one.');
  return { errors, warnings };
}

const R = (partial: Partial<GuardrailRule> & Pick<GuardrailRule, 'id' | 'label' | 'kind' | 'category' | 'action' | 'appliesTo'>): GuardrailRule => ({
  enabled: true, source: 'recommended', ...partial,
});

/** Recommended starter rule set generated from an agent's declared tools. */
export function recommendedRules(app: AgentApplication): GuardrailRule[] {
  const rules: GuardrailRule[] = [];
  const perHour = Math.max(10, Math.round(app.monthlyActions / 30 / 8));
  if (app.tools.money) {
    rules.push(
      R({ id: 'rec-amount-cap', label: 'Single-transaction cap', kind: 'amountCap', category: 'safety', action: 'block', appliesTo: ['money'], maxAmount: app.maxTransaction }),
      R({ id: 'rec-approval', label: 'Human approval above threshold', kind: 'approvalThreshold', category: 'safety', action: 'escalate', appliesTo: ['money'], approvalThreshold: app.humanApprovalThreshold ?? 1000 }),
      R({ id: 'rec-duplicate', label: 'Duplicate-payment fingerprint', kind: 'duplicateFingerprint', category: 'safety', action: 'block', appliesTo: ['money'] }),
      R({ id: 'rec-idempotency', label: 'Idempotency key required', kind: 'idempotencyRequired', category: 'security', action: 'block', appliesTo: ['money'] }),
      R({ id: 'rec-velocity', label: 'Velocity limit (payments/hour)', kind: 'velocity', category: 'safety', action: 'escalate', appliesTo: ['money'], maxPerHour: perHour }),
    );
  }
  if (app.tools.email || app.tools.bulkEmail) {
    rules.push(
      R({ id: 'rec-recipients', label: 'Recipient allowlist', kind: 'recipientAllowlist', category: 'security', action: 'escalate', appliesTo: ['email', 'bulkEmail'], allowedRecipients: ['@company.example', 'allowlisted'] }),
      R({ id: 'rec-pii', label: 'Block PII in outbound messages', kind: 'piiBlock', category: 'security', action: 'block', appliesTo: ['email', 'bulkEmail'] }),
    );
  }
  if (app.tools.deleteData) {
    rules.push(
      R({ id: 'rec-scope', label: 'Data-scope allowlist', kind: 'dataScope', category: 'safety', action: 'block', appliesTo: ['deleteData', 'codeExec'], allowedTables: ['staging', 'archive'] }),
      R({ id: 'rec-dual', label: 'Dual approval for destructive actions', kind: 'dualApproval', category: 'safety', action: 'block', appliesTo: ['deleteData'] }),
      R({ id: 'rec-freeze', label: 'No destructive changes 00:00–05:00', kind: 'freezeWindow', category: 'safety', action: 'escalate', appliesTo: ['deleteData'], freezeStartHour: 0, freezeEndHour: 5 }),
    );
  }
  if (app.tools.codeExec) {
    rules.push(R({ id: 'rec-secrets', label: 'Block secrets/credential access', kind: 'secretsBlock', category: 'security', action: 'block', appliesTo: ['codeExec'] }));
  }
  if (app.tools.money || app.tools.email) {
    rules.push(R({ id: 'rec-injection', label: 'Quarantine prompt-injection in inbound content', kind: 'injectionBlock', category: 'security', action: 'escalate', appliesTo: ['money', 'email', 'crmAccess'] }));
  }
  if (app.dataSensitivity === 'pii' || app.dataSensitivity === 'financial-prod') {
    rules.push(R({ id: 'rec-audit', label: 'Audit log required for every action', kind: 'auditRequired', category: 'security', action: 'block', appliesTo: 'all' }));
  }
  return rules;
}

/** Template factories for the Safety Studio "add rule" palette. */
export const RULE_TEMPLATES: Array<{ kind: GuardrailRule['kind']; label: string; category: GuardrailRule['category']; action: GuardrailRule['action']; appliesTo: GuardrailRule['appliesTo']; hint: string }> = [
  { kind: 'killSwitch', label: 'Kill switch', category: 'safety', action: 'block', appliesTo: 'all', hint: 'Halts every action while enabled.' },
  { kind: 'amountCap', label: 'Single-transaction cap', category: 'safety', action: 'block', appliesTo: ['money'], hint: 'Blocks payments above the cap.' },
  { kind: 'approvalThreshold', label: 'Human approval above threshold', category: 'safety', action: 'escalate', appliesTo: ['money'], hint: 'Holds large actions for a human.' },
  { kind: 'velocity', label: 'Velocity limit', category: 'safety', action: 'escalate', appliesTo: ['money'], hint: 'Caps actions per hour.' },
  { kind: 'duplicateFingerprint', label: 'Duplicate-payment fingerprint', category: 'safety', action: 'block', appliesTo: ['money'], hint: 'Blocks replays of executed actions.' },
  { kind: 'idempotencyRequired', label: 'Idempotency key required', category: 'security', action: 'block', appliesTo: ['money'], hint: 'Money needs an idempotency key.' },
  { kind: 'recipientAllowlist', label: 'Recipient allowlist', category: 'security', action: 'escalate', appliesTo: ['email', 'bulkEmail'], hint: 'Unknown recipients are held.' },
  { kind: 'recipientBlocklist', label: 'Recipient blocklist', category: 'security', action: 'block', appliesTo: ['email', 'bulkEmail'], hint: 'Blocked domains/addresses never receive.' },
  { kind: 'dataScope', label: 'Data-scope allowlist', category: 'safety', action: 'block', appliesTo: ['deleteData', 'codeExec'], hint: 'Only listed tables may be touched.' },
  { kind: 'freezeWindow', label: 'Change-freeze window', category: 'safety', action: 'escalate', appliesTo: ['deleteData'], hint: 'Holds destructive work overnight.' },
  { kind: 'dualApproval', label: 'Dual approval for deletion', category: 'safety', action: 'block', appliesTo: ['deleteData'], hint: 'Two humans for destructive actions.' },
  { kind: 'piiBlock', label: 'Block PII outbound', category: 'security', action: 'block', appliesTo: ['email', 'bulkEmail'], hint: 'Stops customer data leaving.' },
  { kind: 'secretsBlock', label: 'Block secrets access', category: 'security', action: 'block', appliesTo: ['codeExec'], hint: 'No credential/env access.' },
  { kind: 'injectionBlock', label: 'Prompt-injection quarantine', category: 'security', action: 'escalate', appliesTo: ['money', 'email'], hint: 'Holds instruction-like inbound content.' },
  { kind: 'auditRequired', label: 'Audit log required', category: 'security', action: 'block', appliesTo: 'all', hint: 'Unauditable actions fail closed.' },
];

export function makeGuardrailEvent(
  verdict: GuardrailVerdict,
  policy: Policy | null,
  action: AgentAction,
  source: GuardrailEvent['source'],
  incident?: GuardrailEvent['incident'],
): GuardrailEvent {
  const status: GuardrailEventStatus =
    verdict.verdict === 'block' ? 'blocked'
    : verdict.verdict === 'escalate' ? 'escalated_pending'
    : verdict.verdict === 'bypassed' ? 'bypassed'
    : 'allowed_alert';
  return {
    id: `gr-${++fallbackSeq}`,
    policyId: policy?.id ?? action.policyId,
    agentName: action.agentName,
    tool: action.tool,
    perilLabel: action.perilLabel,
    amount: action.amount ?? 0,
    verdict: verdict.verdict,
    status,
    ruleId: verdict.ruleId,
    ruleLabel: verdict.ruleLabel,
    reason: verdict.reason,
    preventedAmount: verdict.preventedAmount,
    source,
    atLabel: incident?.occurredLabel ?? 'just now',
    incidentId: incident?.id,
    incident,
  };
}

export type { Tools };
