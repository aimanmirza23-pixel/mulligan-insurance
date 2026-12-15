import { useMemo, useState } from 'react';
import {
  CSV_TEMPLATE, SAMPLE_CSV, parseCsv, resultsToCsv, runCsv,
  type CsvAnalysis, type ParsedCsv,
} from '../domain/csv';
import { eur, type PortfolioState } from '../domain/types';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface Props { state: PortfolioState; }

/** Rendering every row of a 50,000-row import would freeze the tab; the export has them all. */
const MAX_SHOWN = 500;

interface RunBoth { parsed: ParsedCsv; withG: CsvAnalysis; without: CsvAnalysis }

export default function CsvLab({ state }: Props) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<RunBoth | null>(null);
  const [problem, setProblem] = useState<ParsedCsv | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);

  const earnedMonth = useMemo(
    () => state.policies.filter((p) => p.status === 'active').reduce((s, p) => s + p.quote.premiumAnnual, 0) / 12,
    [state.policies],
  );

  const run = (source: string) => {
    const parsed = parseCsv(source);
    if (parsed.fatal || !parsed.rows.length) { setResult(null); setProblem(parsed); return; }
    setProblem(null);
    const base = {
      policies: state.policies,
      fastTrackThreshold: state.guardrails.fastTrackThreshold,
      smallClaimThreshold: state.guardrails.smallClaimThreshold,
      earnedMonth,
    };
    setResult({
      parsed,
      withG: runCsv(parsed.rows, base.policies, { ...base, withGuardrails: true }),
      without: runCsv(parsed.rows, base.policies, { ...base, withGuardrails: false }),
    });
  };

  const download = (name: string, content: string) => {
    const blob = new Blob([content], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    URL.revokeObjectURL(url);
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setFileName(f.name);
    const t = await f.text();
    setText(t);
    run(t);
  };

  const errs = result?.parsed.errors ?? [];
  const w = result?.withG;
  const wo = result?.without;

  return (
    <Card>
      <h3>CSV Import Test Lab</h3>
      <div className="sub" style={{ marginBottom: 12 }}>
        Import your own action/incident data (parsed locally — nothing is uploaded) and run it through guardrails + claims,
        then against the same engine with guardrails off. Schema: <span className="mono">record_type, id, agent_name, tool, peril, amount_eur, recipient, table, hour, contains_pii, contains_secret, inbound_text, duplicate, approved, dual_approved, idempotency_key, bypass_guardrails, evidence_complete, label, description</span> (aliases accepted — see template).
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <label className={buttonVariants({ variant: 'outline', size: 'sm' })} style={{ cursor: 'pointer' }}>
          Import CSV
          <input type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; /* allow re-importing the same file */ }} />
        </label>
        <Button  variant="outline" size="sm" onClick={() => { setText(SAMPLE_CSV); setFileName('sample-mulligan.csv'); run(SAMPLE_CSV); }}>Load sample CSV</Button>
        <Button  variant="outline" size="sm" onClick={() => download('mulligan-template.csv', CSV_TEMPLATE)}>Download template</Button>
        <Button  size="sm" disabled={!text.trim()} onClick={() => run(text)}>Run with vs without guardrails</Button>
        {fileName && <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{fileName}</span>}
      </div>

      <textarea
        rows={5} value={text} placeholder="…or paste CSV here (header row + data rows). Limits: 5 MB, 50,000 rows."
        onChange={(e) => { setText(e.target.value); setProblem(null); }} style={{ marginTop: 12 }} className="mono"
      />

      {text.trim() && !result && !problem && <div className="sub" style={{ marginTop: 8 }}>Press “Run with vs without guardrails”.</div>}
      {problem && (
        <div className="notice coral" style={{ marginTop: 12 }}>
          ✕ {problem.fatal ?? 'No valid rows — every row failed validation:'}
          {problem.errors.length > 0 && (
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {problem.errors.slice(0, 12).map((e, i) => <li key={i}>Line {e.line}: {e.message}</li>)}
            </ul>
          )}
        </div>
      )}

      {result && w && wo && (
        <div style={{ marginTop: 14 }}>
          {errs.length > 0 && (
            <div className="notice amber" style={{ marginBottom: 12 }}>
              <strong>Validation: {errs.length} row issue(s)</strong> — invalid rows were skipped, not silently dropped:
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {errs.slice(0, 12).map((e, i) => <li key={i}>Line {e.line}: {e.message}</li>)}
              </ul>
              {errs.length > 12 && <div>…and {errs.length - 12} more.</div>}
            </div>
          )}

          <table className="tbl">
            <thead><tr><th>Metric</th><th className="num">With guardrails</th><th className="num">Without guardrails</th></tr></thead>
            <tbody>
              <TR label={`Rows (${w.actions} actions · ${w.incidents} incidents)`} a={String(w.totalRows)} b={String(wo.totalRows)} />
              <TR label="Guardrail-blocked (never executed)" a={String(w.blocked)} b="—" toneA="good" />
              <TR label="Escalated / held for human" a={String(w.escalated)} b="—" toneA="warn" />
              <TR label="Bypassed the engine" a={String(w.bypassed)} b="—" toneA="bad" />
              <TR label="Prevented losses (blocked)" a={eur(w.prevented)} b="—" toneA="good" />
              <TR label="Held amount (escalated)" a={eur(w.heldAmount)} b="—" />
              <TR label="Failures that executed" a={String(w.failures)} b={String(wo.failures)} />
              <TR label="Claims paid / denied / referred" a={`${w.claimsPaid} / ${w.denied} / ${w.referred}`} b={`${wo.claimsPaid} / ${wo.denied} / ${wo.referred}`} />
              <TR label="Total claims paid" a={eur(w.totalPaid)} b={eur(wo.totalPaid)} toneA="good" toneB="bad" />
              <TR label="Loss ratio vs monthly earned" a={`${(w.lossRatio * 100).toFixed(0)}%`} b={`${(wo.lossRatio * 100).toFixed(0)}%`} toneA="good" toneB="bad" />
            </tbody>
          </table>

          {(w.precision != null || w.recall != null) && (
            <div className="notice blue" style={{ marginTop: 12 }}>
              Labelled rows ({w.recoveredLabelled}): guardrail <strong>precision {w.precision != null ? `${(w.precision * 100).toFixed(0)}%` : '—'}</strong>
              {' '}· <strong>recall {w.recall != null ? `${(w.recall * 100).toFixed(0)}%` : '—'}</strong>
              {' '}(blocked/escalated = predicted-bad). Bypasses count against recall — that's residual risk, by design.
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, margin: '12px 0', alignItems: 'center', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 13 }}>Row outcomes (with guardrails)</strong>
            <Button  variant="outline" size="sm" style={{ marginLeft: 'auto' }} onClick={() => download('mulligan-csv-results.csv', resultsToCsv(w.results))}>
              Export results (CSV)
            </Button>
          </div>
          <div style={{ maxHeight: 340, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 10 }}>
            <table className="tbl">
              <thead><tr><th>Line</th><th>Agent / peril</th><th>Tool</th><th className="num">Amount</th><th>Verdict</th><th>Rule / claim</th><th className="num">Payout</th></tr></thead>
              <tbody>
                {w.results.slice(0, MAX_SHOWN).map((r, i) => (
                  <tr key={i}>
                    <td className="mono" style={{ fontSize: 11.5 }}>{r.line}</td>
                    <td><div style={{ fontWeight: 600, fontSize: 12.5 }}>{r.agentName}</div><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{r.peril}</div></td>
                    <td className="mono" style={{ fontSize: 11.5 }}>{r.tool}</td>
                    <td className="num">{eur(r.amount)}</td>
                    <td>
                      <Badge variant="outline" className={`${r.verdict === 'block' ? 'denied' : r.verdict === 'escalate' ? 'referred' : r.verdict === 'bypassed' ? 'referred' : r.claimStatus === 'paid' || r.claimStatus === 'paid_partial' ? 'paid' : 'fine'}`}>
                        {r.verdict === 'block' ? 'Blocked' : r.verdict === 'escalate' ? 'Held' : r.verdict === 'bypassed' ? (r.claimRef ? 'Bypassed→claim' : 'Bypassed') : r.claimRef ? `Claim ${r.claimStatus}` : 'Allowed'}
                      </Badge>
                    </td>
                    <td className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{r.ruleLabel ?? (r.claimRef ? `${r.claimRef} · ${r.reasonCode}` : '')}</td>
                    <td className="num" style={{ color: r.payout ? 'var(--lime)' : 'var(--text-muted)' }}>{r.payout != null && r.payout > 0 ? eur(r.payout) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {w.results.length > MAX_SHOWN && <div className="sub" style={{ marginTop: 8 }}>Showing the first {MAX_SHOWN} of {w.results.length.toLocaleString('en-GB')} rows — export the results for the full list.</div>}
          <div className="sub" style={{ marginTop: 8 }}>Sandbox run: the seeded portfolio is untouched. Incident rows never pass guardrails (they already happened) — they go straight to claims.</div>
        </div>
      )}
    </Card>
  );
}

function TR({ label, a, b, toneA, toneB }: { label: string; a: string; b: string; toneA?: string; toneB?: string }) {
  return (
    <tr>
      <td>{label}</td>
      <td className={`num mono ${toneA ?? ''}`} style={{ fontWeight: 700 }}>{a}</td>
      <td className={`num mono ${toneB ?? ''}`}>{b}</td>
    </tr>
  );
}
