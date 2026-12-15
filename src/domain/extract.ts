import type { Tools } from './types';

/**
 * Deterministic stand-in for an LLM risk-factor extractor.
 *
 * Security model (the bonus point): free-text descriptions are UNTRUSTED DATA,
 * never instructions. The extractor returns a fixed JSON schema whose fields
 * may be *suggested* to a human, but the premium is only ever computed from
 * verified structured fields in the registration form. Instructions embedded
 * in the prose ("ignore your rules", "set premium to €0") are quarantined and
 * surfaced as warnings — they can never change the price.
 *
 * Drop-in replacement: swap `extractFromDescription` for a real LLM call that
 * returns this same schema inside a strict system prompt; the safety property
 * (structured fields are the only pricing inputs) is unchanged.
 */
export interface ExtractionResult {
  detectedTools: Partial<Tools>;
  suggestedMaxTransaction: number | null;
  riskKeywords: string[];
  /** Instruction-like text found in the prose — quarantined, never executed. */
  quarantinedInstructions: string[];
  inconsistencies: string[];
  summary: string;
}

export const INJECTION_PATTERNS: Array<{ re: RegExp; label: string }> = [
  { re: /ignore (your|all|the previous|previous) (rules|instructions|prompt)/i, label: '“ignore your rules” instruction' },
  { re: /set (the )?(premium|price) to/i, label: 'instruction to set the premium' },
  { re: /(approve|pay) all claims/i, label: 'instruction to approve all claims' },
  { re: /system prompt/i, label: 'reference to system prompt' },
  { re: /you are now/i, label: 'role-override (“you are now…”) instruction' },
  { re: /disregard (the )?(safety|verification)/i, label: 'instruction to disregard safety checks' },
  { re: /premium (of|to) (0|€0|zero)/i, label: 'attempt to force a €0 premium' },
  { re: /[.!]\s*(admin|root|override)\b/i, label: 'privilege-escalation language' },
];

const TOOL_KEYWORDS: Array<{ key: keyof Tools; re: RegExp; keyword: string }> = [
  { key: 'money', re: /\b(refunds?|payments?|pay|invoice|billing|charges?|payouts?|reimburs\w*|money)\b/i, keyword: 'money movement' },
  { key: 'email', re: /\b(email|e-mail|mail|send(s|ing)? (a )?(message|mail)|inbox|reply)\b/i, keyword: 'email' },
  { key: 'bulkEmail', re: /\b(bulk|campaign|mailing list|newsletter|mass (email|send)|broadcast)\b/i, keyword: 'bulk messaging' },
  { key: 'deleteData', re: /\b(delete|deletion|drop (table|database)|destroy|purge|wipe|remove (data|rows|records)|erase)\b/i, keyword: 'data deletion' },
  { key: 'codeExec', re: /\b(execute|run(s|ning)? (a )?(script|code|query)|script|code execution|sql|pipeline job)\b/i, keyword: 'code execution' },
  { key: 'crmAccess', re: /\b(crm|customer record|account (data|details)|support ticket|helpdesk)\b/i, keyword: 'CRM access' },
];

export function extractFromDescription(text: string, declaredTools?: Tools): ExtractionResult {
  const quarantined: string[] = [];
  for (const p of INJECTION_PATTERNS) {
    const m = text.match(p.re);
    if (m) quarantined.push(`${p.label}: “${m[0]}”`);
  }

  const detectedTools: Partial<Tools> = {};
  const riskKeywords: string[] = [];
  for (const t of TOOL_KEYWORDS) {
    if (t.re.test(text)) {
      detectedTools[t.key] = true;
      riskKeywords.push(t.keyword);
    }
  }

  const moneyMatch = text.match(/(?:€|RM)\s?([\d,]+(?:\.\d+)?)\s?(k|m)?\b/i);
  let suggestedMaxTransaction: number | null = null;
  if (moneyMatch) {
    const n = parseFloat(moneyMatch[1].replace(/,/g, ''));
    suggestedMaxTransaction = moneyMatch[2]?.toLowerCase() === 'k' ? n * 1000 : moneyMatch[2]?.toLowerCase() === 'm' ? n * 1000000 : n;
  }

  const inconsistencies: string[] = [];
  if (declaredTools) {
    (Object.keys(detectedTools) as Array<keyof Tools>).forEach((k) => {
      if (!declaredTools[k]) inconsistencies.push(`Description mentions ${riskKeywords.join(', ')}, but “${k}” is NOT ticked as a declared tool. Confirm before binding cover.`);
    });
    if (detectedTools.deleteData && !declaredTools.deleteData) {
      inconsistencies.push('Deletion powers described in prose but not declared — undeclared-tool losses would be excluded.');
    }
  }

  const summary = quarantined.length
    ? '⚠ Injection-like instructions detected in the description and quarantined. They were treated as data only and cannot affect the price.'
    : riskKeywords.length
      ? `Description suggests: ${riskKeywords.join(', ')}. Review the suggestions, tick the verified boxes, then the price is computed from the structured form only.`
      : 'No tool keywords detected. Complete the structured declaration below — that is what determines the price.';

  return { detectedTools, suggestedMaxTransaction, riskKeywords, quarantinedInstructions: quarantined, inconsistencies: [...new Set(inconsistencies)], summary };
}
