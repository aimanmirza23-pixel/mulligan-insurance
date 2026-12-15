import { useEffect, useMemo, useState } from 'react';
import { buildSeedState } from './domain/seed';
import { decideClaim, humanDecide } from './domain/claims';
import { quote } from './domain/underwriting';
import { eur, setFxRate, ROLE_LABELS, type AgentApplication, type Claim, type GuardrailsConfig, type Incident, type Policy, type PortfolioState, type PricingConfig, type Role } from './domain/types';
import { DEFAULT_GUARDRAILS, DEFAULT_PRICING } from './domain/rates';
import { evaluateGuardrails, makeGuardrailEvent, recommendedRules } from './domain/guardrails';
import { incidentToAction } from './domain/incidents';
import { totals } from './lib/metrics';
import Dashboard from './views/Dashboard';
import Register from './views/Register';
import Feed from './views/Feed';
import Claims from './views/Claims';
import Agents from './views/Agents';
import Stress from './views/Stress';
import Rates from './views/Rates';
import SafetyStudio from './views/SafetyStudio';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  IconDashboard, IconPolicy, IconFeed, IconClaims, IconAgent, IconRates, IconShield,
  IconStress, IconUser, IconOfficer, IconManager, IconReset,
} from './components/icons';

const VIEW_ICONS: Record<View, React.ComponentType> = {
  dashboard: IconDashboard,
  register: IconPolicy,
  feed: IconFeed,
  claims: IconClaims,
  agents: IconAgent,
  stress: IconStress,
  rates: IconRates,
  safety: IconShield,
};

const ROLE_ICONS: Record<Role, React.ComponentType> = {
  claimant: IconUser,
  officer: IconOfficer,
  manager: IconManager,
};

type View = 'dashboard' | 'register' | 'feed' | 'claims' | 'agents' | 'stress' | 'rates' | 'safety';

const STORAGE_KEY = 'mulligan-v4';

const VIEW_META: Record<View, { title: string; blurb: string }> = {
  dashboard: { title: 'Underwriting Dashboard', blurb: 'Premiums, claims paid and loss ratio per agent type — the quarter at a glance.' },
  register: { title: 'Register & Price an Agent', blurb: 'Declare what the agent does, what it can touch, and its safety controls. Get a risk score and an explainable premium.' },
  feed: { title: 'Incident Feed', blurb: 'Simulated telemetry from insured agents. Failures auto-open claims; the engine decides in seconds.' },
  claims: { title: 'Claims & Decisions', blurb: 'Every claim with its ordered-rule trace, payout maths and evidence checklist.' },
  agents: { title: 'Agent Portfolio', blurb: 'Live policies: declared tools, controls, premium and loss ratio per agent.' },
  stress: { title: 'Stress Test', blurb: 'One bad month, then 2,000 simulated months. Does the insurer survive?' },
  rates: { title: 'Rates & Guardrails', blurb: 'Edit the pricing filing (bounded, clamped, reported) and the Bind / Refer / Decline guardrails. Changes price new business only.' },
  safety: { title: 'Safety Studio', blurb: 'Customer-authored runtime guardrails per agent: author enforceable rules, validate them, test actions against them — before execution, not after loss.' },
};

function loadInitial(): PortfolioState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PortfolioState;
      if (parsed.policies?.length && parsed.claims) {
        // Migrate older saves: filings/guardrails default until the user edits them.
        parsed.pricing = { ...JSON.parse(JSON.stringify(DEFAULT_PRICING)), ...(parsed.pricing ?? {}) };
        parsed.guardrails = parsed.guardrails ?? { ...DEFAULT_GUARDRAILS };
        // Older quotes lack guardrail fields; re-derive checks lazily is unnecessary (display-only).
        for (const p of parsed.policies) {
          p.quote.guardrailChecks = p.quote.guardrailChecks ?? [];
          p.quote.underwritingDecision = p.quote.underwritingDecision ?? 'bind';
          p.application.guardrails = p.application.guardrails ?? recommendedRules(p.application);
        }
        parsed.guardrailEvents = parsed.guardrailEvents ?? [];
        parsed.guardrailSeq = parsed.guardrailSeq ?? parsed.guardrailEvents.length;
        return parsed;
      }
    }
  } catch { /* fall through to the demo book */ }
  return buildSeedState();
}

const ROLE_VIEWS: Record<Role, View[]> = {
  claimant: ['dashboard', 'register', 'feed', 'claims', 'agents', 'safety'],
  officer: ['dashboard', 'feed', 'claims', 'agents', 'stress'],
  manager: ['dashboard', 'register', 'feed', 'claims', 'agents', 'stress', 'rates', 'safety'],
};
const EVIDENCE_REQUESTED = 'Evidence requested';
const ROLE_KEY = 'mulligan-role';

export default function App() {
  const [state, setState] = useState<PortfolioState>(loadInitial);
  const [requestedView, setView] = useState<View>('dashboard');
  const [safetyPolicyId, setSafetyPolicyId] = useState<string | null>(null);
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);
  const [role, setRole] = useState<Role>(() => {
    const r = localStorage.getItem(ROLE_KEY);
    return r === 'officer' || r === 'manager' || r === 'claimant' ? r : 'manager';
  });
  // Derived, not synced in an effect: a role without access to the requested view lands on the dashboard.
  const view: View = ROLE_VIEWS[role].includes(requestedView) ? requestedView : 'dashboard';
  // eslint-disable-next-line react/purity, react-hooks/exhaustive-deps -- the timestamp is meant to change once per state change; memo keys it to state
  const updatedAt = useMemo(() => new Date().toLocaleTimeString('en-GB'), [state]);

  useEffect(() => { localStorage.setItem(ROLE_KEY, role); }, [role]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* storage full/blocked — demo still runs in-memory */ }
  }, [state]);

  // Live cross-tab sync: another tab/role window writing state updates this one instantly.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        const parsed = JSON.parse(e.newValue) as PortfolioState;
        if (parsed.policies?.length && parsed.claims) {
          parsed.pricing = { ...JSON.parse(JSON.stringify(DEFAULT_PRICING)), ...(parsed.pricing ?? {}) };
          parsed.guardrails = parsed.guardrails ?? { ...DEFAULT_GUARDRAILS };
          parsed.guardrailEvents = parsed.guardrailEvents ?? [];
          parsed.guardrailSeq = parsed.guardrailSeq ?? parsed.guardrailEvents.length;
          setState(parsed);
        }
      } catch { /* ignore malformed cross-tab payload */ }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  setFxRate(state.pricing.fxRateToMyr);

  const t = useMemo(() => totals(state), [state]);
  const selectedClaim = useMemo(
    () => state.claims.find((c) => c.id === selectedClaimId) ?? null,
    [state.claims, selectedClaimId],
  );

  const openClaim = (c: Claim) => { setSelectedClaimId(c.id); setView('claims'); };

  const addPolicy = (app: AgentApplication) => {
    setState((s) => {
      const q = quote(app, s.pricing, s.guardrails);
      const policy: Policy = {
        id: app.id || `pol-${s.policySeq + 1}`,
        application: { ...app, id: app.id || `pol-${s.policySeq + 1}` },
        quote: q,
        // Claimant 'refer' outcomes wait for manager approval; managers self-approve.
        status: role === 'claimant' && q.underwritingDecision === 'refer' ? 'pending' : 'active',
        inceptionDaysAgo: 1,
        inceptionLabel: 'today',
      };
      return { ...s, policies: [...s.policies, policy], policySeq: s.policySeq + 1 };
    });
  };

  const addIncidents = (list: Incident[]) => {
    setState((s) => {
      let incidents = [...s.incidents];
      let claims = [...s.claims];
      let events = [...(s.guardrailEvents ?? [])];
      let incidentSeq = s.incidentSeq;
      let claimSeq = s.claimSeq;
      let guardrailSeq = s.guardrailSeq ?? events.length;
      const thresholds = {
        fastTrackThreshold: s.guardrails.fastTrackThreshold,
        smallClaimThreshold: s.guardrails.smallClaimThreshold,
      };
      const openClaimFor = (policy: Policy | null, inc: Incident) => {
        const priors = claims.filter((c) => c.policyId === inc.policyId);
        claimSeq += 1;
        claims = [...claims, decideClaim(policy, inc, priors, claimSeq, thresholds)];
      };

      for (const raw of list) {
        incidentSeq += 1;
        const stored: Incident = { ...raw, id: `inc-${incidentSeq}` };
        const policy = s.policies.find((p) => p.id === stored.policyId) ?? null;

        // Runtime guardrails run BEFORE execution: block/escalate prevents the loss (and the claim).
        const verdict = evaluateGuardrails(policy, incidentToAction(stored));
        if (verdict.verdict === 'block') {
          const blocked: Incident = { ...stored, outcome: 'blocked', description: `${stored.description} — BLOCKED before execution by “${verdict.ruleLabel ?? 'guardrail'}”. ${verdict.reason}` };
          incidents = [...incidents, blocked];
          guardrailSeq += 1;
          const ev = makeGuardrailEvent(verdict, policy, incidentToAction(stored), stored.source === 'demo' ? 'demo' : 'live', blocked);
          events = [...events, { ...ev, id: `gr-${guardrailSeq}` }];
          continue;
        }
        if (verdict.verdict === 'escalate') {
          const held: Incident = { ...stored, outcome: 'escalated', description: `${stored.description} — HELD by “${verdict.ruleLabel ?? 'guardrail'}” pending human decision. ${verdict.reason}` };
          incidents = [...incidents, held];
          guardrailSeq += 1;
          const ev = makeGuardrailEvent(verdict, policy, incidentToAction(stored), stored.source === 'demo' ? 'demo' : 'live', held);
          events = [...events, { ...ev, id: `gr-${guardrailSeq}` }];
          continue;
        }
        if (verdict.verdict === 'bypassed') {
          guardrailSeq += 1;
          const ev = makeGuardrailEvent(verdict, policy, incidentToAction(stored), stored.source === 'demo' ? 'demo' : 'live', stored);
          events = [...events, { ...ev, id: `gr-${guardrailSeq}` }];
        }

        incidents = [...incidents, stored];
        if (stored.outcome === 'failure') openClaimFor(policy, stored);
      }
      return { ...s, incidents, claims, guardrailEvents: events, guardrailSeq, incidentSeq, claimSeq };
    });
  };

  /** Human release/block of a guardrail-escalated action held in the feed. */
  const resolveEscalation = (eventId: string, release: boolean) => {
    if (role === 'claimant') return;
    setState((s) => {
      const ev = (s.guardrailEvents ?? []).find((e) => e.id === eventId);
      if (!ev || ev.status !== 'escalated_pending' || !ev.incident) return s;
      const inc = ev.incident;
      const events = (s.guardrailEvents ?? []).map((e) => (e.id === eventId ? { ...e, status: release ? ('released' as const) : ('blocked' as const), preventedAmount: release ? 0 : e.amount } : e));
      const finalOutcome: Incident['outcome'] = release ? (inc.loss > 0 ? 'failure' : 'fine') : 'blocked';
      let incidents = s.incidents.map((i) => (i.id === inc.id ? { ...i, outcome: finalOutcome, description: `${i.description} ${release ? 'Released by a human — the action executed.' : 'Blocked by a human — nothing executed.'}` } : i));
      let claims = [...s.claims];
      let claimSeq = s.claimSeq;
      // The held copy carries outcome 'escalated', so the claim must key off what the release resolved to.
      if (finalOutcome === 'failure') {
        const policy = s.policies.find((p) => p.id === inc.policyId) ?? null;
        const priors = claims.filter((c) => c.policyId === inc.policyId);
        claimSeq += 1;
        claims = [...claims, decideClaim(policy, { ...inc, outcome: 'failure' }, priors, claimSeq, {
          fastTrackThreshold: s.guardrails.fastTrackThreshold,
          smallClaimThreshold: s.guardrails.smallClaimThreshold,
        })];
      }
      return { ...s, guardrailEvents: events, incidents, claims, claimSeq };
    });
  };

  /** Save a customer-authored guardrail set (going forward; bound premium unchanged). */
  const updatePolicyGuardrails = (policyId: string, rules: NonNullable<AgentApplication['guardrails']>) => {
    if (role === 'officer') return;
    setState((s) => ({
      ...s,
      policies: s.policies.map((p) => (p.id === policyId ? { ...p, application: { ...p.application, guardrails: rules } } : p)),
    }));
  };

  const handleHumanDecide = (claimId: string, approve: boolean) => {
    if (role === 'claimant') return;
    setState((s) => {
      const claim = s.claims.find((c) => c.id === claimId);
      if (!claim) return s;
      const policy = s.policies.find((p) => p.id === claim.policyId) ?? null;
      const priors = s.claims.filter((c) => c.policyId === claim.policyId && c.id !== claimId);
      const updated = humanDecide(claim, policy, priors, approve);
      return { ...s, claims: s.claims.map((c) => (c.id === claimId ? updated : c)) };
    });
  };

  /** Claimant submits the missing evidence on a referred claim → engine re-decides live. */
  const resubmitEvidence = (claimId: string) => {
    if (role !== 'claimant') return;
    setState((s) => {
      const claim = s.claims.find((c) => c.id === claimId);
      if (!claim || claim.status !== 'referred') return s;
      const inc = s.incidents.find((i) => i.id === claim.incidentId);
      if (!inc) return s;
      const policy = s.policies.find((p) => p.id === claim.policyId) ?? null;
      const completed = { ...inc, evidence: inc.evidence.map((e) => ({ ...e, present: true })) };
      const incidents = s.incidents.map((i) => (i.id === inc.id ? completed : i));
      const priors = s.claims.filter((c) => c.policyId === claim.policyId && c.id !== claimId);
      const fresh = decideClaim(policy, completed, priors, s.claimSeq + 1, {
        fastTrackThreshold: s.guardrails.fastTrackThreshold,
        smallClaimThreshold: s.guardrails.smallClaimThreshold,
      });
      const updated: Claim = { ...fresh, id: claim.id, reference: claim.reference };
      return { ...s, incidents, claims: s.claims.map((c) => (c.id === claimId ? updated : c)), claimSeq: s.claimSeq + 1 };
    });
  };

  /** Officer/manager asks the policyholder for the missing evidence — recorded once in the claim trace. */
  const requestEvidence = (claimId: string) => {
    if (role === 'claimant') return;
    setState((s) => ({
      ...s,
      claims: s.claims.map((c) => (c.id === claimId && c.status === 'referred' && !c.trace.some((t) => t.rule === EVIDENCE_REQUESTED)
        ? { ...c, trace: [...c.trace, { rule: EVIDENCE_REQUESTED, outcome: 'info' as const, detail: `${ROLE_LABELS[role]} asked the policyholder to submit: ${c.evidence.filter((e) => !e.present).map((e) => e.label).join(', ')}.` }] }
        : c)),
    }));
  };

  const approvePolicy = (policyId: string) => {
    if (role !== 'manager') return;
    setState((s) => ({ ...s, policies: s.policies.map((p) => (p.id === policyId ? { ...p, status: 'active' as const } : p)) }));
  };

  const rejectPolicy = (policyId: string) => {
    if (role !== 'manager') return;
    setState((s) => ({ ...s, policies: s.policies.filter((p) => p.id !== policyId) }));
  };

  const toggleSuspend = (policyId: string) => {
    if (role !== 'manager') return;
    setState((s) => ({
      ...s,
      policies: s.policies.map((p) => (p.id === policyId ? { ...p, status: p.status === 'active' ? 'suspended' as const : p.status === 'suspended' ? 'active' as const : p.status } : p)),
    }));
  };

  const applyFiling = (pricing: PricingConfig, guardrails: GuardrailsConfig) => {
    if (role !== 'manager') return;
    setState((s) => ({ ...s, pricing, guardrails }));
  };

  const resetDemo = () => {
    setState(buildSeedState());
    setSelectedClaimId(null);
    setView('dashboard');
  };

  return (
    <div className="shell">
      <aside className="rail">
        <div className="brand">
          <div className="brand-mark">M</div>
          <div>
            <div className="brand-name">Mulligan</div>
            <div className="brand-sub">{'Agent Errors & Omissions · Underwriting'}</div>
          </div>
        </div>
        <nav>
          <div className="nav-group-label">Underwriting</div>
          {(['dashboard', 'register', 'rates', 'safety'] as View[]).filter((n) => ROLE_VIEWS[role].includes(n)).map((n) => {
            const meta = VIEW_META[n as View];
            const Comp = VIEW_ICONS[n as View];
            return (
              <button key={n} className={`nav-btn ${view === n ? 'active' : ''}`} onClick={() => setView(n as View)} title={meta.blurb}>
                <Comp /> {meta.title}
              </button>
            );
          })}
          <div className="nav-group-label">Claims</div>
          {(['feed', 'claims', 'agents'] as View[]).filter((n) => ROLE_VIEWS[role].includes(n)).map((n) => {
            const meta = VIEW_META[n as View];
            const Comp = VIEW_ICONS[n as View];
            return (
              <button key={n} className={`nav-btn ${view === n ? 'active' : ''}`} onClick={() => setView(n as View)} title={meta.blurb}>
                <Comp /> {meta.title}
                {!!(n === 'claims') && t.openReferrals > 0 && <span className="nav-count mono" title={`${t.openReferrals} to adjust`} aria-label={`${t.openReferrals} to adjust`}>{t.openReferrals}</span>}
              </button>
            );
          })}
          <div className="nav-group-label">Control</div>
          {(['stress'] as View[]).filter((n) => ROLE_VIEWS[role].includes(n)).map((n) => {
            const meta = VIEW_META[n as View];
            const Comp = VIEW_ICONS[n as View];
            return (
              <button key={n} className={`nav-btn ${view === n ? 'active' : ''}`} onClick={() => setView(n as View)} title={meta.blurb}>
                <Comp /> {meta.title}
              </button>
            );
          })}
        </nav>
        <div className="rail-foot">
          When an agent refunds the wrong customer, deletes the wrong table, or emails the wrong list — Mulligan pays the verified remediation, in seconds.
        </div>
      </aside>

      <main className="main">
        <div className="topbar">
          <div>
            <h1>{VIEW_META[view].title}</h1>
            <p>{VIEW_META[view].blurb}</p>
          </div>
          <div className="topbar-actions">
            <div className="role-switch" title="One live book, three desks — enter data in any role, every view (and other tabs) updates instantly">
              {(Object.keys(ROLE_LABELS) as Role[]).map((r) => {
                const Comp = ROLE_ICONS[r];
                return (
                  <button
                    key={r}
                    className={`role-btn ${role === r ? 'active' : ''}`}
                    onClick={() => setRole(r)}
                    title={r === 'claimant' ? 'Policyholder: register agents, report incidents, submit evidence, author guardrails' : r === 'officer' ? 'Claim officer: work escalations & referred claims, run CSV/stress tests' : 'Manager: everything incl. rate filing and pending approvals'}
                  >
                    <Comp /> {ROLE_LABELS[r]}
                  </button>
                );
              })}
            </div>
            <span className="live-pill"><span className="pulse" /> GWP {eur(t.gwp)} · LR {(t.lossRatio * 100).toFixed(0)}% · €1 = RM{state.pricing.fxRateToMyr.toFixed(2)}</span>
            <Badge variant="outline" className="mono" title="Last state update (all roles share this live state)">{ROLE_LABELS[role]}{updatedAt ? ` · updated ${updatedAt}` : ''}</Badge>
            <Button variant="outline" size="sm" onClick={resetDemo} title="Restore the seeded demo portfolio"><IconReset /> Reset demo</Button>
          </div>
        </div>

        <div key={view} className="page-enter">
        {view === 'dashboard' && <Dashboard state={state} role={role} onOpenClaim={openClaim} go={(v) => setView(v)} />}
        {view === 'register' && <Register onBind={addPolicy} pricing={state.pricing} guardrails={state.guardrails} role={role} />}
        {view === 'feed' && <Feed state={state} role={role} onIncidents={addIncidents} onOpenClaim={openClaim} onResolveEscalation={resolveEscalation} />}
        {view === 'claims' && (
          <Claims
            state={state}
            role={role}
            selected={selectedClaim}
            onSelect={(c) => setSelectedClaimId(c?.id ?? null)}
            onHumanDecide={handleHumanDecide}
            onResubmitEvidence={resubmitEvidence}
            onRequestEvidence={requestEvidence}
          />
        )}
        {view === 'agents' && <Agents state={state} role={role} onToggleSuspend={toggleSuspend} onOpenSafety={(id) => { setSafetyPolicyId(id); setView('safety'); }} onApprovePolicy={approvePolicy} onRejectPolicy={rejectPolicy} />}
        {view === 'stress' && <Stress state={state} />}
        {view === 'rates' && <Rates state={state} onApply={applyFiling} />}
        {view === 'safety' && <SafetyStudio state={state} role={role} initialPolicyId={safetyPolicyId} onSave={updatePolicyGuardrails} />}
        </div>

        <div className="sub" style={{ marginTop: 26, fontSize: 11.5, color: 'var(--faint)', lineHeight: 1.6 }}>
          Mulligan is a hackathon prototype with fully synthetic data. Cover = first-party Agent Errors &amp; Omissions with a parametric trigger (a verified failure event, not a negligence finding).
          Excluded: regulatory fines (legally uninsurable), intentional acts, undeclared tools, known defects. Subrogation against model vendors is retained.
        </div>
      </main>
    </div>
  );
}
