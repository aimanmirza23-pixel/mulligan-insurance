import { guardrailTotals, perType, totals, pct, lrClass, lrColor } from '../lib/metrics';
import { eur, type Claim, type PortfolioState, type Role } from '../domain/types';
import { Kpi, PremiumVsClaims, StatusBadge } from '../components/ui';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface Props {
  state: PortfolioState;
  role: Role;
  onOpenClaim: (c: Claim) => void;
  go: (view: 'register' | 'feed' | 'claims' | 'stress') => void;
}

export default function Dashboard({ state, role, onOpenClaim, go }: Props) {
  const t = totals(state);
  const gr = guardrailTotals(state);
  const rows = perType(state);
  const worst = rows[0];
  const recent = [...state.claims].slice(-6).reverse();
  const empty = state.policies.length === 0;
  const maxTxn = Math.max(0, ...state.policies.map((p) => p.application.maxTransaction));

  return (
    <div>
      {role === 'manager' && !empty && (
        <div className="grid kpis" style={{ marginBottom: 14 }}>
          <Kpi label="Gross written premium" value={eur(t.gwp)} note="Annual premium across active agent policies" />
          <Kpi label="Earned premium · 90 days" value={eur(t.earned)} note="Premium earned in the current quarter" />
          <Kpi label="Claims paid" value={eur(t.paid)} note={`${t.paidClaims} claims paid · ${t.deniedClaims} denied · ${t.openReferrals} awaiting a human`} />
          <Kpi
            label="Loss ratio (paid)"
            value={pct(t.lossRatio)}
            tone={lrClass(t.lossRatio)}
            note={<>Target ≤ 65%. Underwriting result this quarter: <span className={t.underwritingResult >= 0 ? 'good' : 'bad'}>{eur(t.underwritingResult)}</span></>}
          />
        </div>
      )}

      {worst && worst.lossRatio > 1 && (
        <div className="notice coral" style={{ marginBottom: 14 }}>
          <strong>Where the book is bleeding:</strong> {worst.label} is running at <strong>{pct(worst.lossRatio)}</strong> loss ratio
          {' '}({eur(worst.paid)} paid against {eur(worst.earned)} earned). Mulligan's answer is not just to pay — renewal pricing raises that segment automatically (see recommendations below).
        </div>
      )}

      {role !== 'manager' && !empty && (
        <Card style={{ marginBottom: 14 }}>
          {role === 'claimant' ? (
            <>
              <h3>Your Desk — Policyholder View</h3>
              <div className="sub">
                {state.policies.filter((p) => p.status === 'pending').length} application(s) awaiting manager approval ·{' '}
                {t.openReferrals} claim(s) referred — submit missing evidence from the claim drawer and the engine re-decides instantly ·{' '}
                guardrails have prevented {eur(gr.prevented)} of losses on your agents so far.
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <Button  variant="outline" size="sm" onClick={() => go('register')}>Register an agent</Button>
                <Button  variant="outline" size="sm" onClick={() => go('feed')}>Report an incident</Button>
                <Button  variant="outline" size="sm" onClick={() => go('claims')}>My claims &amp; evidence</Button>
              </div>
            </>
          ) : (
            <>
              <h3>Your Desk — Claim Officer Queue</h3>
              <div className="sub">
                {t.openReferrals} referred claim(s) awaiting your decision · {gr.escalatedPending} guardrail escalation(s) held in the feed ·{' '}
                {gr.blocked} actions blocked before execution this quarter. Approvals and evidence resubmissions appear here the moment they happen.
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <Button  size="sm" onClick={() => go('claims')}>Review referred claims</Button>
                <Button  variant="outline" size="sm" onClick={() => go('feed')}>Review escalations</Button>
                <Button  variant="outline" size="sm" onClick={() => go('stress')}>Open CSV test lab</Button>
              </div>
            </>
          )}
        </Card>
      )}
      {role === 'manager' && !empty && (
        <div className="notice blue" style={{ marginBottom: 14 }}>
          <strong>Manager desk:</strong> {state.policies.filter((p) => p.status === 'pending').length} pending application(s) in Agents · filing FX €1 = RM{state.pricing.fxRateToMyr.toFixed(2)}, target LR {(state.pricing.targetLossRatio * 100).toFixed(0)}% · {t.openReferrals} referred claims · {gr.escalatedPending} held escalations. Switch roles (left rail) to see the claimant/officer experience on this same live data.
        </div>
      )}

      {empty ? (
        <Card style={{ maxWidth: 760 }}>
          <h3>Your Book Is Empty — This Is the Live Version</h3>
          <div className="sub" style={{ marginBottom: 14 }}>
            There is no pre-loaded demo data. Register an agent to get a real risk score and premium,
            then report an incident: guardrails evaluate it before execution and a claim is opened with
            its full decision trace. Every change is saved in this browser and syncs to other open tabs instantly.
          </div>
          <div style={{ display: 'grid', gap: 10, marginBottom: 16 }}>
            {[
              ['1', 'Register & price an agent', 'Declare its tools, money reach and safety controls.'],
              ['2', 'Report an incident', 'Enter the loss in RM; the guardrail engine and claims engine run live.'],
              ['3', 'Work the claim', 'Claimants submit evidence, officers decide referrals, managers see the book.'],
            ].map(([n, title, body]) => (
              <div key={n} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <span className="mono" style={{ width: 22, height: 22, borderRadius: 6, background: 'rgba(22,50,79,.08)', color: 'var(--brand)', fontWeight: 800, fontSize: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 22px' }}>{n}</span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{title}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>{body}</div>
                </div>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(role === 'claimant' || role === 'manager') && (
              <Button onClick={() => go('register')}>+ Register your first agent</Button>
            )}
            {role === 'claimant' && <Button  variant="outline" onClick={() => go('feed')}>Report an incident</Button>}
            {(role === 'officer' || role === 'manager') && <Button  variant="outline" onClick={() => go('feed')}>Open the incident feed</Button>}
            {role === 'manager' && <Button  variant="outline" onClick={() => go('stress')}>Stress test the empty book</Button>}
          </div>
        </Card>
      ) : (
      <div className="grid" style={{ gridTemplateColumns: '1.55fr 1fr', alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 14 }}>
          <Card>
            <h3>Loss Ratio by Agent Type</h3>
            <div className="sub" style={{ marginBottom: 14 }}>Paid claims ÷ earned premium (90-day). White tick = 65% target. Scale capped at 150%.</div>
            {rows.map((r) => {
              const w = Math.min(100, (r.lossRatio / 1.5) * 100);
              const targetLeft = (0.65 / 1.5) * 100;
              return (
                <div key={r.type} style={{ display: 'grid', gridTemplateColumns: '170px 1fr 64px', gap: 12, alignItems: 'center', marginBottom: 11 }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>{r.label}</div>
                    <div style={{ fontSize: 11, color: 'var(--faint)' }}>{r.agents} agent{r.agents > 1 ? 's' : ''} · {r.claims} claims</div>
                  </div>
                  <div className="bar-track" style={{ height: 13 }}>
                    <div className="bar-fill" style={{ width: `${w}%`, background: lrColor(r.lossRatio) }} />
                    <div className="bar-target" style={{ left: `${targetLeft}%` }} />
                  </div>
                  <div className="mono" style={{ fontSize: 15, fontWeight: 800, textAlign: 'right', color: lrColor(r.lossRatio) }}>{pct(r.lossRatio)}</div>
                </div>
              );
            })}
          </Card>

          <Card>
            <h3>Earned Premium vs Claims Paid</h3>
            <div className="sub" style={{ marginBottom: 14 }}>Per agent type, 90-day quarter.</div>
            <PremiumVsClaims rows={rows.map((r) => ({ label: r.label, earned: r.earned, paid: r.paid }))} />
          </Card>

          <Card>
            <h3>Renewal Recommendations</h3>
            <div className="sub" style={{ marginBottom: 10 }}>The quarter's losses feed straight back into next quarter's price.</div>
            <table className="tbl">
              <thead><tr><th>Agent type</th><th className="num">Loss ratio</th><th>Recommendation</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.type}>
                    <td style={{ fontWeight: 650 }}>{r.label}</td>
                    <td className="num" style={{ color: lrColor(r.lossRatio), fontWeight: 700 }}>{pct(r.lossRatio)}</td>
                    <td>
                      <Badge variant="outline" className={`${r.recTone === 'up' ? 'referred' : r.recTone === 'down' ? 'paid' : ''}`}>{r.recommendation}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>

        <div style={{ display: 'grid', gap: 14 }}>
          <Card>
            <h3>Incident → Claim → Decision</h3>
            <div className="sub" style={{ marginBottom: 12 }}>Every failure opens a claim; every claim gets a recorded reason.</div>
            <div className="funnel">
              <div className="funnel-box">
                <div className="mono" style={{ fontSize: 24, fontWeight: 800 }}>{t.incidents}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>actions tracked</div>
              </div>
              <div className="funnel-arrow">→</div>
              <div className="funnel-box">
                <div className="mono" style={{ fontSize: 24, fontWeight: 800, color: 'var(--coral)' }}>{t.failures}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>failures</div>
              </div>
              <div className="funnel-arrow">→</div>
              <div className="funnel-box">
                <div className="mono" style={{ fontSize: 24, fontWeight: 800 }}>{t.claimsCount}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>claims opened</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <Badge variant="outline" className="paid">{t.paidClaims} paid</Badge>
              <Badge variant="outline" className="denied">{t.deniedClaims} denied</Badge>
              <Badge variant="outline" className="referred">{t.openReferrals} referred to a human</Badge>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
              <Button  size="sm" onClick={() => go('feed')}>Play incident feed</Button>
              {role !== 'officer' && <Button  variant="outline" size="sm" onClick={() => go('register')}>Register an agent</Button>}
              {role !== 'claimant' && <Button  variant="outline" size="sm" onClick={() => go('stress')}>Run stress test</Button>}
            </div>
          </Card>

          <Card>
            <h3>Capital &amp; Reserves</h3>
            <div style={{ display: 'grid', gap: 10, marginTop: 10, fontSize: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-muted)' }}>Free capital buffer</span><span className="mono" style={{ fontWeight: 700 }}>{eur(state.capitalBuffer)}</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-muted)' }}>Claims paid (quarter)</span><span className="mono" style={{ fontWeight: 700 }}>{eur(t.paid)}</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-muted)' }}>Buffer coverage</span><span className="mono" style={{ fontWeight: 700, color: 'var(--lime)' }}>{t.paid ? `${(state.capitalBuffer / t.paid).toFixed(1)}× paid claims` : '—'}</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-muted)' }}>Largest single transaction</span><span className="mono" style={{ fontWeight: 700 }}>{eur(maxTxn)}</span></div>
            </div>
            <div className="sub" style={{ marginTop: 12 }}>Run the stress test to see whether the buffer survives a bad month.</div>
          </Card>

          <Card>
            <h3>🛡 Guardrails in Action</h3>
            <div className="sub" style={{ marginBottom: 10 }}>Runtime prevention before execution — insurance covers what gets through.</div>
            <div style={{ display: 'grid', gap: 9, fontSize: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-muted)' }}>Losses prevented (blocked)</span><span className="mono good" style={{ fontWeight: 800 }}>{eur(gr.prevented)} · {gr.blocked} actions</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-muted)' }}>Held for human decision</span><span className={`mono ${gr.escalatedPending ? 'warn' : ''}`} style={{ fontWeight: 700 }}>{gr.escalatedPending} pending</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-muted)' }}>Bypassed the engine</span><span className="mono" style={{ fontWeight: 700, color: gr.bypassed ? 'var(--coral)' : 'var(--text-muted)' }}>{gr.bypassed} → claims</span></div>
            </div>
            <div className="sub" style={{ marginTop: 10 }}>Authors edit per-agent rules in <strong>Safety Studio</strong>; imported CSVs are tested in the <strong>Stress Test</strong> page. Guardrails stop the routine mistakes — Mulligan still pays for the bypasses.</div>
            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <Button  variant="outline" size="sm" onClick={() => go('feed' as never)}>Review escalations</Button>
            </div>
          </Card>

          <Card style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '14px 18px 8px' }}>
              <h3>Recent Claims</h3>
              <div className="sub">Click any claim to see the full decision trace.</div>
            </div>
            <table className="tbl">
              <tbody>
                {recent.map((c) => (
                  <tr key={c.id} className="clickable-row" onClick={() => onOpenClaim(c)}>
                    <td>
                      <div className="mono" style={{ fontSize: 12, fontWeight: 700 }}>{c.reference}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{c.agentName}</div>
                    </td>
                    <td className="num" style={{ fontWeight: 700, color: c.payout ? 'var(--lime)' : 'var(--text-muted)' }}>{eur(c.payout)}</td>
                    <td style={{ textAlign: 'right' }}><StatusBadge status={c.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      </div>
      )}
    </div>
  );
}
