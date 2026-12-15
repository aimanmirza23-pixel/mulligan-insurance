import { earnedFor } from '../lib/metrics';
import { AGENT_TYPE_LABELS, TOOL_LABELS, eur, type PortfolioState, type Role } from '../domain/types';
import { lrColor } from '../components/ui';

interface Props {
  state: PortfolioState;
  role: Role;
  onToggleSuspend: (policyId: string) => void;
  onOpenSafety: () => void;
  onApprovePolicy: (policyId: string) => void;
  onRejectPolicy: (policyId: string) => void;
}

export default function Agents({ state, role, onToggleSuspend, onOpenSafety, onApprovePolicy, onRejectPolicy }: Props) {
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="notice blue">
        Every live agent, its declared tools, and what its quarter looks like. Suspend a policy and its claims will be denied as <span className="mono">NO_POLICY</span> — cover must be re-bound before it acts again.
      </div>
      {state.policies.map((p) => {
        const app = p.application;
        const claims = state.claims.filter((c) => c.policyId === p.id);
        const paid = claims.reduce((s, c) => s + c.payout, 0);
        const earned = earnedFor(p.quote.premiumAnnual, p.inceptionDaysAgo);
        const lr = earned > 0 ? paid / earned : 0;
        const incidents = state.incidents.filter((i) => i.policyId === p.id);
        const declaredTools = (Object.keys(TOOL_LABELS) as Array<keyof typeof TOOL_LABELS>).filter((k) => app.tools[k]);
        const controlCount = Object.values(app.controls).filter(Boolean).length;
        const agentEvents = (state.guardrailEvents ?? []).filter((e) => e.policyId === p.id);
        const prevented = agentEvents.filter((e) => e.status === 'blocked').reduce((s, e) => s + e.preventedAmount, 0);
        const activeRules = (app.guardrails ?? []).filter((r) => r.enabled).length;
        return (
          <div key={p.id} className="card">
            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <div className={`grade-badge grade-${p.quote.grade}`}>{p.quote.grade}</div>
              <div style={{ minWidth: 220 }}>
                <div style={{ fontSize: 16, fontWeight: 800 }}>{app.name}</div>
                <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{app.company} · {AGENT_TYPE_LABELS[app.agentType]} · incepted {p.inceptionLabel}</div>
                <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                  <span className={`badge ${p.status === 'active' ? 'paid' : p.status === 'pending' ? 'referred' : 'denied'}`}>{p.status === 'active' ? '● Active' : p.status === 'pending' ? '⏳ Awaiting manager approval' : '○ Suspended'}</span>
                  <span className="badge mono">risk {p.quote.riskScore}/100</span>
                  {declaredTools.map((k) => <span key={k} className="badge">{TOOL_LABELS[k].split(' /')[0]}</span>)}
                  <span className="badge mono" title="Enforceable runtime guardrails — edit in Safety Studio">🛡 {activeRules} guardrails{prevented ? ` · blocked ${eur(prevented)}` : ''}</span>
                </div>
              </div>
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 22, flexWrap: 'wrap' }}>
                <div>
                  <div className="kpi-label">Premium</div>
                  <div className="mono" style={{ fontSize: 17, fontWeight: 800 }}>{eur(p.quote.premiumAnnual)}<span style={{ fontSize: 11, color: 'var(--faint)' }}>/yr</span></div>
                  <div style={{ fontSize: 11.5, color: 'var(--faint)' }}>limit {eur(app.limit)} · ded. {eur(app.deductible)}</div>
                </div>
                <div>
                  <div className="kpi-label">Loss ratio</div>
                  <div className="mono" style={{ fontSize: 17, fontWeight: 800, color: lrColor(lr) }}>{(lr * 100).toFixed(0)}%</div>
                  <div style={{ fontSize: 11.5, color: 'var(--faint)' }}>{eur(paid)} paid / {eur(earned)} earned</div>
                </div>
                <div>
                  <div className="kpi-label">Activity</div>
                  <div className="mono" style={{ fontSize: 17, fontWeight: 800 }}>{incidents.length}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--faint)' }}>{claims.length} claims · {controlCount} controls</div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignSelf: 'center', flexWrap: 'wrap' }}>
                  {p.status === 'pending' && role === 'manager' && (
                    <>
                      <button className="btn small primary" onClick={() => onApprovePolicy(p.id)}>✓ Approve &amp; bind</button>
                      <button className="btn small danger" onClick={() => onRejectPolicy(p.id)}>Reject</button>
                    </>
                  )}
                  {p.status === 'pending' && role !== 'manager' && (
                    <span className="badge referred">⏳ Manager approval pending — not covered yet</span>
                  )}
                  <button className="btn small" onClick={onOpenSafety}>🛡 Safety Studio</button>
                  {role === 'manager' && p.status !== 'pending' && (
                    <button className="btn small" onClick={() => onToggleSuspend(p.id)}>
                      {p.status === 'active' ? 'Suspend policy' : 'Reinstate policy'}
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className="bar-track" style={{ marginTop: 14, height: 8 }}>
              <div className="bar-fill" style={{ width: `${Math.min(100, lr * 100)}%`, background: lrColor(lr) }} />
            </div>
            {app.safetyRules && <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 10 }}><strong style={{ color: 'var(--text)' }}>Declared safety rules:</strong> {app.safetyRules}</div>}
          </div>
        );
      })}
    </div>
  );
}
