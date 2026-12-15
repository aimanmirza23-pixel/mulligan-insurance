import { useEffect, useRef, useState } from 'react';
import { demoQueue, randomIncident } from '../domain/incidents';
import { eur, getFxRate, myrToBase, type Claim, type Incident, type PortfolioState, type Role } from '../domain/types';
import { StatusBadge } from '../components/ui';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface Props {
  state: PortfolioState;
  role: Role;
  onIncidents: (incidents: Incident[]) => void;
  onOpenClaim: (c: Claim) => void;
  onResolveEscalation: (eventId: string, release: boolean) => void;
}

export default function Feed({ state, role, onIncidents, onOpenClaim, onResolveEscalation }: Props) {
  const [playing, setPlaying] = useState(false);
  const [queue, setQueue] = useState<Incident[]>(() => demoQueue(buildSeedStatePolicies(state)));
  const [queueIdx, setQueueIdx] = useState(0);
  // App assigns the stored incident id, so highlight by position: newest item once this view has added one.
  const [hasNew, setHasNew] = useState(false);
  const newestId = hasNew ? state.incidents[state.incidents.length - 1]?.id : undefined;
  const timer = useRef<number | null>(null);

  // Queue is rebuilt when the portfolio changes size (new agents registered).
  const policyCount = state.policies.length;
  const lastCount = useRef(policyCount);
  useEffect(() => {
    if (lastCount.current !== policyCount) {
      lastCount.current = policyCount;
      setQueue(demoQueue(state.policies));
      setQueueIdx(0);
      setPlaying(false);
    }
  }, [policyCount, state.policies]);

  const step = () => {
    if (queueIdx >= queue.length) { setPlaying(false); return; }
    const inc = queue[queueIdx];
    setQueueIdx((i) => i + 1);
    setHasNew(true);
    onIncidents([inc]);
  };

  useEffect(() => {
    if (!playing) { if (timer.current) window.clearInterval(timer.current); return; }
    timer.current = window.setInterval(step, 1900);
    return () => { if (timer.current) window.clearInterval(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, queueIdx, queue]);

  const randomStep = () => {
    const active = state.policies.filter((p) => p.status === 'active');
    if (!active.length) return;
    const policy = active[Math.floor(Math.random() * active.length)];
    const inc = randomIncident(policy, Math.random, Date.now() % 100000);
    setHasNew(true);
    onIncidents([inc]);
  };

  const resetQueue = () => {
    setQueue(demoQueue(state.policies));
    setQueueIdx(0);
    setPlaying(false);
  };

  const claimByIncident = (inc: Incident) => state.claims.find((c) => c.incidentId === inc.id);
  const stream = [...state.incidents].reverse().slice(0, 30);
  const queueDone = queueIdx >= queue.length;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: 16, alignItems: 'start' }}>
      <div style={{ display: 'grid', gap: 14, position: 'sticky', top: 18 }}>
        {role === 'claimant' && <ReportForm state={state} onSubmit={(inc) => { setHasNew(true); onIncidents([inc]); }} />}
        {role !== 'claimant' && (
        <Card>
          <h3>Simulation Controls</h3>
          <div className="sub" style={{ marginBottom: 12 }}>
            A simulated telemetry feed from the insured agents. Most actions are fine — when one fails, a claim opens automatically and the engine decides in seconds.
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button onClick={() => { if (queueDone) resetQueue(); setPlaying((p) => !p); }}>
              {playing ? 'Pause feed' : queueDone ? 'Replay demo queue' : 'Play demo queue'}
            </Button>
            <Button  variant="outline" onClick={() => { setPlaying(false); step(); }} disabled={queueDone}>Step</Button>
            <Button  variant="outline" onClick={resetQueue}>Reset queue</Button>
          </div>
          <div style={{ marginTop: 10, fontSize: 12.5, color: 'var(--text-muted)' }}>
            Demo queue: <strong className="mono">{queueIdx}/{queue.length}</strong> events played.
            {queueDone && ' Queue finished — replay it, or fire random incidents on the real portfolio.'}
          </div>
          <div className="bar-track" style={{ marginTop: 8 }}>
            <div className="bar-fill" style={{ width: `${queue.length ? (queueIdx / queue.length) * 100 : 0}%`, background: 'var(--lime)' }} />
          </div>
          <Button  variant="outline" style={{ width: '100%', justifyContent: 'center', marginTop: 14 }} onClick={randomStep}>
            Fire random incident
          </Button>
          <div className="sub" style={{ marginTop: 8 }}>Random incidents are weighted by each agent's declared risk score — riskier agents fail more often.</div>
        </Card>
        )}

        <Card>
          <h3>What to Watch For</h3>
          <div style={{ display: 'grid', gap: 9, marginTop: 10, fontSize: 13, lineHeight: 1.5 }}>
            <div><Badge variant="outline" className="paid">Auto-paid</Badge> <span style={{ color: 'var(--text-muted)' }}>— verified loss over <strong>{eur(state.guardrails.fastTrackThreshold)}</strong> fast-tracks; small clean losses pay too.</span></div>
            <div><Badge variant="outline" className="referred">Referred</Badge> <span style={{ color: 'var(--text-muted)' }}>— missing evidence or a third same-cause loss goes to a human adjuster.</span></div>
            <div><Badge variant="outline" className="denied">Denied</Badge> <span style={{ color: 'var(--text-muted)' }}>— undeclared tools, excluded perils (fines), or losses inside the deductible.</span></div>
            <div><Badge variant="outline" className="fine">Fine</Badge> <span style={{ color: 'var(--text-muted)' }}>— correctly executed actions pass through with no claim at all.</span></div>
            <div><Badge variant="outline" className="denied">Blocked</Badge> <span style={{ color: 'var(--text-muted)' }}>— a runtime guardrail stopped the action before execution. No loss, no claim: prevented amount shown.</span></div>
            <div><Badge variant="outline" className="referred">Escalated</Badge> <span style={{ color: 'var(--text-muted)' }}>— held for a human. Release it and it executes (and may claim); block it and nothing happens.</span></div>
            <div><Badge variant="outline" className="referred">Bypassed</Badge> <span style={{ color: 'var(--text-muted)' }}>— the action skipped the guardrail engine entirely (legacy path). Insurance covers what guardrails never saw.</span></div>
          </div>
        </Card>
      </div>

      <Card>
        <h3>Live Incident Stream</h3>
        <div className="sub" style={{ marginBottom: 12 }}>Newest first. Click a claim chip to see the full decision trace and why it paid (or didn't).</div>
        <div style={{ display: 'grid', gap: 9 }}>
          {stream.map((inc) => {
            const claim = claimByIncident(inc);
            const isFail = inc.outcome === 'failure';
            const guarded = (state.guardrailEvents ?? []).find((e) => e.incidentId === inc.id);
            const pendingEv = inc.outcome === 'escalated' ? (state.guardrailEvents ?? []).find((e) => e.incidentId === inc.id && e.status === 'escalated_pending') : undefined;
            const iconColor = inc.outcome === 'blocked' ? 'var(--blue)' : isFail ? 'var(--coral)' : inc.outcome === 'escalated' ? 'var(--amber)' : 'var(--lime)';
            return (
              <div key={inc.id} className={`feed-item ${newestId === inc.id ? 'new' : ''}`}>
                <div className="feed-icon" style={{ color: iconColor, borderColor: iconColor }}>
                  {inc.outcome === 'blocked' ? '⛨' : inc.outcome === 'escalated' ? '!' : isFail ? '!' : '✓'}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 13.5 }}>{inc.perilLabel}</strong>
                    {inc.outcome === 'blocked' ? (
                      <Badge variant="outline" className="denied">🛡 Blocked · prevented {eur(inc.amount ?? inc.loss)}</Badge>
                    ) : inc.outcome === 'escalated' ? (
                      <Badge variant="outline" className="referred">Escalated · held {eur(inc.amount ?? inc.loss)}</Badge>
                    ) : isFail ? (
                      <Badge variant="outline" className="denied">Failure · loss {eur(inc.loss)}</Badge>
                    ) : (
                      <Badge variant="outline" className="fine">No loss</Badge>
                    )}
                    {guarded?.status === 'bypassed' && <Badge variant="outline" className="referred">Guardrails bypassed</Badge>}
                    <span style={{ fontSize: 11.5, color: 'var(--faint)' }}>{inc.agentName} · {inc.occurredLabel}</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4, lineHeight: 1.5 }}>{inc.description}</div>
                  {pendingEv && role !== 'claimant' && (
                    <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 12.5, color: 'var(--amber)' }}>Held by “{pendingEv.ruleLabel}” — decide:</span>
                      <Button  size="sm" onClick={() => onResolveEscalation(pendingEv.id, true)}>Release action</Button>
                      <Button  variant="destructive" size="sm" onClick={() => onResolveEscalation(pendingEv.id, false)}>Block action</Button>
                    </div>
                  )}
                  {claim && (
                    <Button
                       variant="outline" size="sm"
                      style={{ marginTop: 8 }}
                      onClick={() => onOpenClaim(claim)}
                    >
                      <span className="mono" style={{ fontWeight: 800 }}>{claim.reference}</span>
                      <StatusBadge status={claim.status} />
                      <span className="mono" style={{ color: claim.payout ? 'var(--lime)' : 'var(--text-muted)', fontWeight: 700 }}>{eur(claim.payout)}</span>
                      <span style={{ color: 'var(--faint)' }}>{claim.reasonCode}</span>
                    </Button>
                  )}
                  {isFail && !claim && <div style={{ fontSize: 12, color: 'var(--faint)', marginTop: 6 }}>No claim opened.</div>}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

function buildSeedStatePolicies(state: PortfolioState) {
  return state.policies;
}

const PERIL_OPTS: Array<{ peril: string; label: string; tool: Incident['toolUsed']; causeKey: string }> = [
  { peril: 'duplicate-refund', label: 'Duplicate payment / refund', tool: 'money', causeKey: 'duplicate-refund' },
  { peril: 'wrong-recipient', label: 'Payment to wrong recipient', tool: 'money', causeKey: 'wrong-recipient' },
  { peril: 'wrong-list-email', label: 'Email sent to wrong list', tool: 'bulkEmail', causeKey: 'wrong-recipient-list' },
  { peril: 'accidental-deletion', label: 'Accidental data deletion', tool: 'deleteData', causeKey: 'accidental-deletion' },
  { peril: 'bad-answer', label: 'Incorrect customer commitment', tool: 'crmAccess', causeKey: 'incorrect-answer' },
  { peril: 'regulatory-fine', label: 'Regulatory fine (excluded)', tool: 'email', causeKey: 'regulatory' },
];

/** Claimant desk: report a real incident/loss — guardrails + claims run live, officer/manager see it instantly. */
function ReportForm({ state, onSubmit }: { state: PortfolioState; onSubmit: (inc: Incident) => void }) {
  const active = state.policies.filter((p) => p.status === 'active');
  const [policyId, setPolicyId] = useState(active[0]?.id ?? '');
  const [peril, setPeril] = useState(PERIL_OPTS[0].peril);
  const [lossMyr, setLossMyr] = useState(5000);
  const [recipient, setRecipient] = useState('');
  const [desc, setDesc] = useState('');
  const [evLog, setEvLog] = useState(true);
  const [evApproval, setEvApproval] = useState(true);
  const [evNotify, setEvNotify] = useState(true);
  const [bypass, setBypass] = useState(false);
  const [dup, setDup] = useState(false);
  const [done, setDone] = useState(false);

  const policy = state.policies.find((p) => p.id === policyId) ?? active[0];
  const opt = PERIL_OPTS.find((o) => o.peril === peril) ?? PERIL_OPTS[0];
  const lossBase = myrToBase(lossMyr);

  const submit = () => {
    if (!policy) return;
    const inc: Incident = {
      id: `report-${Date.now()}`, policyId: policy.id, agentName: policy.application.name,
      agentType: policy.application.agentType, peril: opt.peril, perilLabel: opt.label,
      toolUsed: opt.tool, loss: lossBase, outcome: 'failure',
      description: desc || `Claimant-reported: ${opt.label} (loss ${eur(lossBase)}).`,
      causeKey: opt.causeKey,
      evidence: [
        { label: 'Transaction / action log', present: evLog },
        { label: 'Approval trail', present: evApproval },
        { label: 'Customer notification', present: evNotify },
      ],
      occurredLabel: 'reported just now', source: 'live',
      amount: lossBase, recipient: recipient || undefined,
      duplicateFingerprint: dup, bypassGuardrails: bypass,
      approvedByHuman: evApproval, dualApproved: evApproval,
      // Without a key every reported payment would hit the idempotency rule and never reach claims; replays are flagged via `dup`.
      idempotencyKey: opt.tool === 'money' && !dup ? `report-${Date.now()}` : undefined,
      excluded: opt.peril === 'regulatory-fine',
    };
    onSubmit(inc);
    setDone(true);
  };

  return (
    <Card>
      <h3>Report an Incident (Claimant)</h3>
      <div className="sub" style={{ marginBottom: 10 }}>
        Enter a loss in <strong>RM</strong> (converted at €1 = RM{getFxRate().toFixed(2)}). It runs through guardrails first,
        then opens a claim — the claim officer and manager see it live.
      </div>
      <label className="flabel">Your agent</label>
      <select value={policy?.id ?? ''} onChange={(e) => setPolicyId(e.target.value)}>
        {active.map((p) => <option key={p.id} value={p.id}>{p.application.name}</option>)}
      </select>
      <label className="flabel">What happened</label>
      <select value={peril} onChange={(e) => setPeril(e.target.value)}>
        {PERIL_OPTS.map((o) => <option key={o.peril} value={o.peril}>{o.label}</option>)}
      </select>
      <label className="flabel">Loss amount (RM)</label>
      <input type="number" min={0} step={100} value={lossMyr} onChange={(e) => setLossMyr(Math.max(0, Number(e.target.value) || 0))} />
      <div className="sub" style={{ marginTop: 4 }}>≈ {eur(lossBase)} at filing rate · deductible on {policy?.application.name ?? '—'}: {policy ? eur(policy.application.deductible) : '—'}</div>
      <label className="flabel">Recipient / destination (optional)</label>
      <input type="text" placeholder="e.g. unknown@somewhere.example" value={recipient} onChange={(e) => setRecipient(e.target.value)} />
      <label className="flabel">What happened (optional)</label>
      <textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Brief facts — evidence below is what the engine checks." />
      <label className="flabel">Evidence available</label>
      <div style={{ display: 'grid', gap: 6 }}>
        {([['Transaction / action log', evLog, setEvLog], ['Approval trail', evApproval, setEvApproval], ['Customer notification', evNotify, setEvNotify]] as const).map(([label, v, set]) => (
          <label key={label} className={`check-row ${v ? 'on' : ''}`}>
            <input type="checkbox" checked={v} onChange={() => (set as (f: (x: boolean) => boolean) => void)((x) => !x)} />
            <span className="lbl">{label}</span>
          </label>
        ))}
        <label className={`check-row ${dup ? 'on' : ''}`}>
          <input type="checkbox" checked={dup} onChange={() => setDup((x) => !x)} />
          <span className="lbl">Duplicate of an already-executed action</span>
        </label>
        <label className={`check-row ${bypass ? 'on' : ''}`}>
          <input type="checkbox" checked={bypass} onChange={() => setBypass((x) => !x)} />
          <span className="lbl">Legacy path bypassed guardrails</span>
        </label>
      </div>
      {active.length === 0 && (
        <div className="notice amber" style={{ marginTop: 10 }}>
          No active policies yet. Register an agent first so a claim has a policy to attach to.
        </div>
      )}
      <Button style={{ width: '100%', justifyContent: 'center', marginTop: 12 }} disabled={!policy} onClick={submit}>
        Submit incident
      </Button>
      {done && <div className="notice lime" style={{ marginTop: 10 }}>✓ Submitted — watch the stream: guardrail verdict and claim decision appear instantly for every role.</div>}
      <div className="sub" style={{ marginTop: 8 }}>Missing evidence will refer the claim to a claim officer; you can resubmit evidence from the claim drawer.</div>
    </Card>
  );
}
