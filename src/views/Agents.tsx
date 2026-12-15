import { earnedFor } from '../lib/metrics';
import { AGENT_TYPE_LABELS, TOOL_LABELS, eur, type PortfolioState, type Role } from '../domain/types';
import { lrColor } from '../lib/metrics';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface Props {
  state: PortfolioState;
  role: Role;
  onToggleSuspend: (policyId: string) => void;
  onOpenSafety: (policyId: string) => void;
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
          <Card key={p.id}>
            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <div className={`grade-badge grade-${p.quote.grade}`}>{p.quote.grade}</div>
              <div style={{ minWidth: 220 }}>
                <div style={{ fontSize: 16, fontWeight: 800 }}>{app.name}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{app.company} · {AGENT_TYPE_LABELS[app.agentType]} · incepted {p.inceptionLabel}</div>
                <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                  <Badge variant="outline" className={`${p.status === 'active' ? 'paid' : p.status === 'pending' ? 'referred' : 'denied'}`}>{p.status === 'active' ? '● Active' : p.status === 'pending' ? '⏳ Awaiting manager approval' : '○ Suspended'}</Badge>
                  <Badge variant="outline" className="mono">risk {p.quote.riskScore}/100</Badge>
                  {declaredTools.map((k) => <Badge key={k}  variant="outline">{TOOL_LABELS[k].split(' /')[0]}</Badge>)}
                  <Badge variant="outline" className="mono" title="Enforceable runtime guardrails — edit in Safety Studio">🛡 {activeRules} guardrails{prevented ? ` · blocked ${eur(prevented)}` : ''}</Badge>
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
                      <Button  size="sm" onClick={() => onApprovePolicy(p.id)}>Approve &amp; bind</Button>
                      <Button  variant="destructive" size="sm" onClick={() => onRejectPolicy(p.id)}>Decline</Button>
                    </>
                  )}
                  {p.status === 'pending' && role !== 'manager' && (
                    <Badge variant="outline" className="referred">⏳ Manager approval pending — not covered yet</Badge>
                  )}
                  {role !== 'officer' && <Button  variant="outline" size="sm" onClick={() => onOpenSafety(p.id)}>Open Safety Studio</Button>}
                  {role === 'manager' && p.status !== 'pending' && (
                    <Button  variant="outline" size="sm" onClick={() => onToggleSuspend(p.id)}>
                      {p.status === 'active' ? 'Suspend policy' : 'Reinstate policy'}
                    </Button>
                  )}
                </div>
              </div>
            </div>
            <div className="bar-track" style={{ marginTop: 14, height: 8 }}>
              <div className="bar-fill" style={{ width: `${Math.min(100, lr * 100)}%`, background: lrColor(lr) }} />
            </div>
            {app.safetyRules && <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 10 }}><strong style={{ color: 'var(--text)' }}>Declared safety rules:</strong> {app.safetyRules}</div>}
          </Card>
        );
      })}
    </div>
  );
}
