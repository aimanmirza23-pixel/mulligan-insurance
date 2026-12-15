import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { eur, type Claim, type ClaimStatus, type PortfolioState, type Role } from '../domain/types';
import { ClaimRow, StatusBadge } from '../components/ui';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface Props {
  state: PortfolioState;
  role: Role;
  selected: Claim | null;
  onSelect: (c: Claim | null) => void;
  onHumanDecide: (claimId: string, approve: boolean) => void;
  onResubmitEvidence: (claimId: string) => void;
  onRequestEvidence: (claimId: string) => void;
}

type Filter = 'all' | ClaimStatus;

export default function Claims({ state, role, selected, onSelect, onHumanDecide, onResubmitEvidence, onRequestEvidence }: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  const counts = useMemo(() => ({
    all: state.claims.length,
    paid: state.claims.filter((c) => c.status === 'paid' || c.status === 'paid_partial').length,
    denied: state.claims.filter((c) => c.status === 'denied').length,
    referred: state.claims.filter((c) => c.status === 'referred').length,
  }), [state.claims]);

  const list = [...state.claims].reverse().filter((c) =>
    filter === 'all' ? true : filter === 'paid' ? (c.status === 'paid' || c.status === 'paid_partial') : c.status === filter,
  );

  const evidenceRequested = Boolean(selected?.trace.some((s) => s.rule === 'Evidence requested'));

  return (
    <div>
      <Card style={{ marginBottom: 14 }}>
        <h3>How Every Claim Is Decided — Ordered Rules, Recorded Reasons</h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10, alignItems: 'center' }}>
          {[
            '1 Active policy', '2 Declared tool', '3 Covered peril', '4 Evidence complete',
            '5 Deductible', '6 Recurrence check', `7 Loss > ${eur(state.guardrails.fastTrackThreshold)} ⇒ auto-pay`, `8 Small clean (≤ ${eur(state.guardrails.smallClaimThreshold)}) ⇒ auto-pay`, '9 Limit cap',
          ].map((r, i, arr) => (
            <span key={r} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Badge variant="outline" className={`${i === 6 ? 'paid' : ''}`}>{r}</Badge>
              {i < arr.length - 1 && <span style={{ color: 'var(--faint)' }}>→</span>}
            </span>
          ))}
        </div>
        <div className="sub" style={{ marginTop: 10 }}>
          Payout = loss − deductible, capped at the remaining policy limit. Anything unverifiable is referred to a human adjuster — never auto-denied silently.
        </div>
      </Card>

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ display: 'flex', gap: 8, padding: '14px 18px', flexWrap: 'wrap', alignItems: 'center' }}>
          <h3 style={{ marginRight: 6 }}>Claims Register</h3>
          {(['all', 'paid', 'denied', 'referred'] as Filter[]).map((f) => (
            <button key={f} className={`chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
              {f === 'all' ? 'All' : f[0].toUpperCase() + f.slice(1)} · {(counts as Record<string, number>)[f]}
            </button>
          ))}
          <span className="sub" style={{ marginLeft: 'auto' }}>Click a row for the full audit trace.</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="tbl">
            <thead>
              <tr><th>Ref</th><th>Agent / peril</th><th className="num">Loss</th><th className="num">Payout</th><th>Status</th><th>Reason code</th><th>When</th></tr>
            </thead>
            <tbody>
              {list.map((c) => <ClaimRow key={c.id} claim={c} onOpen={onSelect} />)}
              {list.length === 0 && (
                <tr><td colSpan={7} style={{ color: 'var(--text-muted)', padding: 18 }}>No claims in this bucket yet — play the incident feed to generate some.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {selected && createPortal(
        <>
          <div className="drawer-scrim" onClick={() => onSelect(null)} />
          <aside className="drawer">
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <div>
                <div className="mono" style={{ fontSize: 12, color: 'var(--faint)', fontWeight: 700 }}>{selected.reference} · {selected.createdLabel}</div>
                <h2 style={{ margin: '4px 0 2px', fontSize: 20 }}>{selected.agentName}</h2>
                <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>{selected.perilLabel} · via “{selected.toolUsed}”</div>
              </div>
              <Button  variant="outline" size="sm" style={{ marginLeft: 'auto' }} onClick={() => onSelect(null)}>Close</Button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginTop: 16 }}>
              <Card style={{ padding: 12 }}>
                <div className="kpi-label">Verified loss</div>
                <div className="mono" style={{ fontSize: 19, fontWeight: 800, marginTop: 4 }}>{eur(selected.loss)}</div>
              </Card>
              <Card style={{ padding: 12 }}>
                <div className="kpi-label">Deductible</div>
                <div className="mono" style={{ fontSize: 19, fontWeight: 800, marginTop: 4 }}>−{eur(selected.deductible)}</div>
              </Card>
              <Card style={{ padding: 12, borderColor: selected.payout ? 'rgba(184,230,46,0.5)' : undefined }}>
                <div className="kpi-label">Payout</div>
                <div className="mono" style={{ fontSize: 19, fontWeight: 800, marginTop: 4, color: selected.payout ? 'var(--lime)' : 'var(--text-muted)' }}>{eur(selected.payout)}</div>
              </Card>
            </div>

            <div style={{ marginTop: 14, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <StatusBadge status={selected.status} />
              <Badge variant="outline">{selected.decisionKind === 'fast-track' ? 'Fast-track auto-pay' : selected.decisionKind === 'human' ? 'Human adjuster' : selected.decisionKind === 'denied' ? 'Auto-denied' : 'Automatic'}</Badge>
              <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{selected.reasonCode}</span>
            </div>

            <div className={`notice ${selected.payout ? 'lime' : selected.status === 'referred' ? 'amber' : 'coral'}`} style={{ marginTop: 14 }}>
              <strong>Why:</strong> {selected.reasonText}
            </div>

            {selected.status === 'referred' && role === 'claimant' && selected.reasonCode !== 'EVIDENCE_INCOMPLETE' && (
              <div className="notice amber" style={{ marginTop: 14 }}>Your evidence is complete. A claim officer has to decide this one — there is nothing more for you to submit.</div>
            )}
            {selected.status === 'referred' && role === 'claimant' && selected.reasonCode === 'EVIDENCE_INCOMPLETE' && (
              <Card style={{ marginTop: 14, borderColor: 'rgba(255,180,84,0.5)' }}>
                <h3>Your Move — Submit Evidence</h3>
                <div className="sub" style={{ marginBottom: 12 }}>This claim was referred because evidence is incomplete. Submit the full evidence pack and the engine re-decides instantly (claim officers see the update live). You cannot approve your own claim.</div>
                <Button onClick={() => onResubmitEvidence(selected.id)}>Submit evidence &amp; re-decide</Button>
              </Card>
            )}
            {selected.status === 'referred' && role !== 'claimant' && (
              <Card style={{ marginTop: 14, borderColor: 'rgba(255,180,84,0.5)' }}>
                <h3>Adjuster Action Required</h3>
                <div className="sub" style={{ marginBottom: 12 }}>A human must verify this one. Approve pays loss − deductible (capped at the remaining limit); deny closes it at zero. Both are written to the trace. (Claimants can also resubmit evidence, which re-decides automatically.)</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Button onClick={() => onHumanDecide(selected.id, true)}>Approve &amp; pay</Button>
                  <Button  variant="destructive" onClick={() => onHumanDecide(selected.id, false)}>Deny claim</Button>
                  {selected.reasonCode === 'EVIDENCE_INCOMPLETE' && (
                    <Button  variant="outline" disabled={evidenceRequested} onClick={() => onRequestEvidence(selected.id)}>{evidenceRequested ? 'Evidence requested ✓' : 'Request evidence'}</Button>
                  )}
                </div>
              </Card>
            )}

            <h3 style={{ margin: '20px 0 10px' }}>Decision Trace</h3>
            <div>
              {selected.trace.map((s, i) => (
                <div key={i}>
                  <div className="trace-step">
                    <div className="trace-ico" style={{
                      color: s.outcome === 'pass' ? 'var(--lime)' : s.outcome === 'fail' ? 'var(--coral)' : s.outcome === 'refer' ? 'var(--amber)' : 'var(--blue)',
                      borderColor: s.outcome === 'pass' ? 'rgba(184,230,46,0.55)' : s.outcome === 'fail' ? 'rgba(255,122,102,0.55)' : s.outcome === 'refer' ? 'rgba(255,180,84,0.55)' : 'rgba(110,195,255,0.5)',
                    }}>
                      {s.outcome === 'pass' ? '✓' : s.outcome === 'fail' ? '✕' : s.outcome === 'refer' ? '!' : 'i'}
                    </div>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>{s.rule}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>{s.detail}</div>
                    </div>
                  </div>
                  {i < selected.trace.length - 1 && <div className="trace-line" />}
                </div>
              ))}
            </div>

            <h3 style={{ margin: '20px 0 10px' }}>Evidence Checklist</h3>
            <div style={{ display: 'grid', gap: 7 }}>
              {selected.evidence.map((e, i) => (
                <div key={i} style={{ display: 'flex', gap: 9, alignItems: 'center', fontSize: 13 }}>
                  <span style={{ color: e.present ? 'var(--lime)' : 'var(--coral)', fontWeight: 800 }}>{e.present ? '✓' : '✕'}</span>
                  <span style={{ color: e.present ? 'var(--text)' : 'var(--text-muted)' }}>{e.label}</span>
                  {!e.present && <Badge variant="outline" className="denied">missing</Badge>}
                </div>
              ))}
            </div>

            <Button
               variant="outline" size="sm"
              style={{ marginTop: 20 }}
              onClick={() => {
                const blob = new Blob([JSON.stringify(selected, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url; a.download = `${selected.reference.toLowerCase()}.json`; a.click();
                URL.revokeObjectURL(url);
              }}
            >
              Export audit pack (JSON)
            </Button>
            <div className="sub" style={{ marginTop: 10 }}>Every payout above carries this trace — the “why” is part of the product, not an afterthought.</div>
          </aside>
        </>,
        document.body
      )}
    </div>
  );
}
