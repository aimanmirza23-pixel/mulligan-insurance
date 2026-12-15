import type { ReactNode } from 'react';
import { eur, type Claim, type ClaimStatus } from '../domain/types';

export function StatusBadge({ status }: { status: ClaimStatus }) {
  const label = status === 'paid_partial' ? 'Paid (capped)' : status.charAt(0).toUpperCase() + status.slice(1);
  return <span className={`badge ${status}`}>{label}</span>;
}

export function Kpi({ label, value, note, tone }: { label: string; value: ReactNode; note?: ReactNode; tone?: string }) {
  return (
    <div className="card">
      <div className="kpi-label">{label}</div>
      <div className={`kpi-value mono ${tone ?? ''}`}>{value}</div>
      {note && <div className="kpi-note">{note}</div>}
    </div>
  );
}

export function RiskMeter({ score }: { score: number }) {
  return (
    <div>
      <div className="risk-bar">
        <div className="risk-needle" style={{ left: `${score}%` }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--faint)', marginTop: 5 }}>
        <span>0 · low risk</span><span>50</span><span>100 · high risk</span>
      </div>
    </div>
  );
}

export function lrColor(lr: number) {
  if (lr > 1) return 'var(--coral)';
  if (lr > 0.65) return 'var(--amber)';
  return 'var(--lime)';
}

/** Grouped premium-vs-claims bars per agent type (hand-built, no chart lib). */
export function PremiumVsClaims({ rows }: { rows: Array<{ label: string; earned: number; paid: number }> }) {
  const max = Math.max(1, ...rows.map((r) => Math.max(r.earned, r.paid)));
  return (
    <div>
      {rows.map((r) => (
        <div key={r.label} style={{ display: 'grid', gridTemplateColumns: '150px 1fr 118px', gap: 12, alignItems: 'center', marginBottom: 12 }}>
          <div style={{ fontSize: 12.5, fontWeight: 650 }}>{r.label}</div>
          <div style={{ display: 'grid', gap: 4 }}>
            <div className="bar-track" title={`Earned premium ${eur(r.earned)}`}>
              <div className="bar-fill" style={{ width: `${(r.earned / max) * 100}%`, background: 'var(--blue)' }} />
            </div>
            <div className="bar-track" title={`Claims paid ${eur(r.paid)}`}>
              <div className="bar-fill" style={{ width: `${(r.paid / max) * 100}%`, background: r.paid > r.earned ? 'var(--coral)' : 'var(--lime)' }} />
            </div>
          </div>
          <div className="mono" style={{ fontSize: 11.5, textAlign: 'right', color: 'var(--muted)' }}>
            <span style={{ color: 'var(--blue)' }}>{eur(r.earned)}</span> earned<br />
            <span style={{ color: r.paid > r.earned ? 'var(--coral)' : 'var(--lime)' }}>{eur(r.paid)}</span> paid
          </div>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 18, fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
        <span><span style={{ display: 'inline-block', width: 10, height: 10, background: 'var(--blue)', borderRadius: 3, marginRight: 6 }} />Earned premium (90-day)</span>
        <span><span style={{ display: 'inline-block', width: 10, height: 10, background: 'var(--lime)', borderRadius: 3, marginRight: 6 }} />Claims paid</span>
        <span><span style={{ display: 'inline-block', width: 10, height: 10, background: 'var(--coral)', borderRadius: 3, marginRight: 6 }} />Paid &gt; earned</span>
      </div>
    </div>
  );
}

export function ClaimRow({ claim, onOpen }: { claim: Claim; onOpen: (c: Claim) => void }) {
  return (
    <tr className="clickable-row" onClick={() => onOpen(claim)}>
      <td className="mono" style={{ fontWeight: 700 }}>{claim.reference}</td>
      <td>
        <div style={{ fontWeight: 650 }}>{claim.agentName}</div>
        <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{claim.perilLabel}</div>
      </td>
      <td className="num">{eur(claim.loss)}</td>
      <td className="num" style={{ fontWeight: 700, color: claim.payout ? 'var(--lime)' : 'var(--muted)' }}>{eur(claim.payout)}</td>
      <td><StatusBadge status={claim.status} /></td>
      <td className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>{claim.reasonCode}</td>
      <td style={{ color: 'var(--faint)', fontSize: 12 }}>{claim.createdLabel}</td>
    </tr>
  );
}
