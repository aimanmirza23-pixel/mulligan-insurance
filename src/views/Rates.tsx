import { useMemo, useState } from 'react';
import {
  DEFAULT_GUARDRAILS, DEFAULT_PRICING, GUARDRAIL_BOUNDS, PRICING_BOUNDS,
  validateGuardrails, validatePricing,
} from '../domain/rates';
import { quote } from '../domain/underwriting';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  AGENT_TYPE_LABELS, CONTROL_LABELS, TOOL_LABELS, eur,
  type AgentType, type ControlKey, type GuardrailsConfig, type PortfolioState, type PricingConfig,
} from '../domain/types';

interface Props {
  state: PortfolioState;
  onApply: (pricing: PricingConfig, guardrails: GuardrailsConfig) => void;
}

function NumField(props: {
  label: string; value: number; min: number; max: number; step: number;
  suffix?: string; onChange: (v: number) => void; hint?: string;
}) {
  return (
    <label style={{ display: 'block' }}>
      <span className="flabel" style={{ margin: '10px 0 5px' }}>{props.label}</span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <input
          type="number" value={props.value} min={props.min} max={props.max} step={props.step}
          onChange={(e) => props.onChange(Number(e.target.value))}
          style={{ flex: 1 }}
        />
        {props.suffix && <span style={{ fontSize: 12, color: 'var(--faint)' }}>{props.suffix}</span>}
      </span>
      <span style={{ display: 'block', fontSize: 10.5, color: 'var(--faint)', marginTop: 3 }}>
        Guardrail bounds {props.min}–{props.max}{props.hint ? ` · ${props.hint}` : ''}
      </span>
    </label>
  );
}

const pctField = (v: number) => Math.round(v * 1000) / 10; // 0.65 -> 65

export default function Rates({ state, onApply }: Props) {
  const [draftP, setDraftP] = useState<PricingConfig>(() => JSON.parse(JSON.stringify(state.pricing)));
  const [draftG, setDraftG] = useState<GuardrailsConfig>({ ...state.guardrails });
  const [appliedAt, setAppliedAt] = useState<string | null>(null);

  const validatedP = useMemo(() => validatePricing(draftP), [draftP]);
  const validatedG = useMemo(() => validateGuardrails(draftG), [draftG]);
  const adjustments = [...validatedP.adjustments, ...validatedG.adjustments];
  const dirty = JSON.stringify(validatedP.config) !== JSON.stringify(state.pricing) || JSON.stringify(validatedG.config) !== JSON.stringify(state.guardrails);

  // Shadow check: re-quote the existing book under the draft filing (premiums stay bound at inception).
  const shadow = useMemo(() => {
    return state.policies.map((p) => {
      const q = quote(p.application, validatedP.config, validatedG.config);
      return { name: p.application.name, type: AGENT_TYPE_LABELS[p.application.agentType], decision: q.underwritingDecision, premium: q.premiumAnnual, bound: p.quote.premiumAnnual };
    });
  }, [state.policies, validatedP.config, validatedG.config]);
  const shadowCounts = {
    bind: shadow.filter((s) => s.decision === 'bind').length,
    refer: shadow.filter((s) => s.decision === 'refer').length,
    decline: shadow.filter((s) => s.decision === 'decline').length,
  };

  const setP = <K extends keyof PricingConfig>(k: K, v: PricingConfig[K]) => setDraftP((d) => ({ ...d, [k]: v }));
  const setG = <K extends keyof GuardrailsConfig>(k: K, v: GuardrailsConfig[K]) => setDraftG((d) => ({ ...d, [k]: v }));

  const apply = () => {
    onApply(validatedP.config, validatedG.config);
    setAppliedAt(new Date().toLocaleTimeString('en-GB'));
  };
  const resetDrafts = () => {
    setDraftP(JSON.parse(JSON.stringify(DEFAULT_PRICING)));
    setDraftG({ ...DEFAULT_GUARDRAILS });
  };

  const toggleRows: Array<[keyof GuardrailsConfig, string, string]> = [
    ['requireIdempotencyForMoney', 'Idempotency keys mandatory for money-moving agents', 'No idempotency + money tool = Decline.'],
    ['requireDualApprovalForDelete', 'Dual approval mandatory for data deletion', 'Deletion without dual approval = Decline.'],
    ['requireRollbackForDelete', 'Rollback/restore mandatory for data deletion', 'Deletion without restore = Refer.'],
    ['referAutonomousMoneyOrDelete', 'Refer fully-autonomous money/deletion agents', 'Autonomous + money or delete = senior review.'],
  ];

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="notice blue">
        <strong>How rate changes work:</strong> edited rates are clamped to hard bounds (see each field) and price <strong>new quotes only</strong>.
        In-force policies keep the premium they were bound at — repricing never rewrites history. Claims thresholds (fast-track / small-claim)
        apply to claims decided after the filing changes.
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 14, alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 14 }}>
          {/* ---- Premium rates ---- */}
          <Card>
            <h3>Premium Rates</h3>
            <div className="sub">The waterfall inputs. Target loss ratio is the big lever: lower it and every new premium rises.</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
              <NumField label={PRICING_BOUNDS.fxRateToMyr.label} value={draftP.fxRateToMyr} min={3} max={8} step={0.01} suffix="MYR / €1"
                hint="All money displays in RM at this rate; stored amounts stay EUR-base and loss ratios are unaffected."
                onChange={(v) => setP('fxRateToMyr', v)} />
              <NumField label={PRICING_BOUNDS.targetLossRatio.label} value={pctField(draftP.targetLossRatio)} min={30} max={85} step={1} suffix="%"
                onChange={(v) => setP('targetLossRatio', v / 100)} />
              <NumField label={PRICING_BOUNDS.volatilityLoad.label} value={pctField(draftP.volatilityLoad)} min={0} max={50} step={1} suffix="%"
                onChange={(v) => setP('volatilityLoad', v / 100)} />
              <NumField label={PRICING_BOUNDS.volatilityLoadHighRisk.label} value={pctField(draftP.volatilityLoadHighRisk)} min={0} max={75} step={1} suffix="%"
                onChange={(v) => setP('volatilityLoadHighRisk', v / 100)} />
              <NumField label={PRICING_BOUNDS.highRiskScoreThreshold.label} value={draftP.highRiskScoreThreshold} min={50} max={90} step={1}
                onChange={(v) => setP('highRiskScoreThreshold', v)} />
              <NumField label={PRICING_BOUNDS.policyFee.label} value={draftP.policyFee} min={0} max={5000} step={50}
                onChange={(v) => setP('policyFee', v)} />
              <NumField label={PRICING_BOUNDS.minimumPremium.label} value={draftP.minimumPremium} min={500} max={10000} step={100}
                onChange={(v) => setP('minimumPremium', v)} />
            </div>
          </Card>

          {/* ---- Frequency & severity by type ---- */}
          <Card>
            <h3>Frequency &amp; Severity by Agent Type</h3>
            <div className="sub">Base failure rate per 1,000 actions, and average-severity as % of the largest transaction.</div>
            <table className="tbl" style={{ marginTop: 8 }}>
              <thead><tr><th>Agent type</th><th className="num">Base rate /1,000 actions</th><th className="num">Severity % of max tx</th><th className="num">Base risk points</th></tr></thead>
              <tbody>
                {(Object.keys(AGENT_TYPE_LABELS) as AgentType[]).map((t) => (
                  <tr key={t}>
                    <td style={{ fontWeight: 650 }}>{AGENT_TYPE_LABELS[t]}</td>
                    <td className="num"><input type="number" step={0.001} min={0.0005} max={0.2} value={draftP.baseRatePer1000[t]}
                      onChange={(e) => setP('baseRatePer1000', { ...draftP.baseRatePer1000, [t]: Number(e.target.value) })} style={{ width: 110, textAlign: 'right' }} /></td>
                    <td className="num"><input type="number" step={1} min={1} max={60} value={pctField(draftP.severityPct[t])}
                      onChange={(e) => setP('severityPct', { ...draftP.severityPct, [t]: Number(e.target.value) / 100 })} style={{ width: 90, textAlign: 'right' }} /> %</td>
                    <td className="num"><input type="number" step={1} min={0} max={20} value={draftP.typeBasePoints[t]}
                      onChange={(e) => setP('typeBasePoints', { ...draftP.typeBasePoints, [t]: Number(e.target.value) })} style={{ width: 80, textAlign: 'right' }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2px 20px', marginTop: 10 }}>
              {(Object.keys(draftP.toolSeverityAdd) as Array<keyof PricingConfig['toolSeverityAdd']>).map((k) => (
                <NumField key={k} label={`Severity add-on: ${TOOL_LABELS[k]}`} value={draftP.toolSeverityAdd[k]} min={0} max={30000} step={100}
                  onChange={(v) => setP('toolSeverityAdd', { ...draftP.toolSeverityAdd, [k]: v })} />
              ))}
            </div>
          </Card>

          {/* ---- Control credits ---- */}
          <Card>
            <h3>Control Credits (Risk Points)</h3>
            <div className="sub">How many risk points each verified control removes — the risk-coach savings come from here.</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2px 20px', marginTop: 6 }}>
              {(Object.keys(CONTROL_LABELS) as ControlKey[]).map((k) => (
                <NumField key={k} label={CONTROL_LABELS[k]} value={draftP.controlPoints[k]} min={0} max={12} step={1} suffix="pts"
                  onChange={(v) => setP('controlPoints', { ...draftP.controlPoints, [k]: v })} />
              ))}
            </div>
          </Card>

          {/* ---- Guardrails ---- */}
          <Card>
            <h3>Guardrails — Bind / Refer / Decline</h3>
            <div className="sub">Hard appetite limits evaluated on every quote, plus the claims auto-pay authority thresholds.</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
              <NumField label={GUARDRAIL_BOUNDS.declineScore.label} value={draftG.declineScore} min={70} max={98} step={1}
                onChange={(v) => setG('declineScore', v)} />
              <NumField label={GUARDRAIL_BOUNDS.referScore.label} value={draftG.referScore} min={40} max={95} step={1}
                onChange={(v) => setG('referScore', v)} />
              <NumField label={GUARDRAIL_BOUNDS.highRiskDeductibleScore.label} value={draftG.highRiskDeductibleScore} min={40} max={95} step={1}
                onChange={(v) => setG('highRiskDeductibleScore', v)} />
              <NumField label={GUARDRAIL_BOUNDS.minDeductibleHighRisk.label} value={draftG.minDeductibleHighRisk} min={0} max={10000} step={250}
                onChange={(v) => setG('minDeductibleHighRisk', v)} />
              <NumField label={GUARDRAIL_BOUNDS.fastTrackThreshold.label} value={draftG.fastTrackThreshold} min={1000} max={100000} step={500}
                onChange={(v) => setG('fastTrackThreshold', v)} />
              <NumField label={GUARDRAIL_BOUNDS.smallClaimThreshold.label} value={draftG.smallClaimThreshold} min={100} max={10000} step={100}
                onChange={(v) => setG('smallClaimThreshold', v)} />
              <NumField label={GUARDRAIL_BOUNDS.maxPremiumAnnual.label} value={draftG.maxPremiumAnnual} min={10000} max={1000000} step={5000}
                onChange={(v) => setG('maxPremiumAnnual', v)} />
              <NumField label={GUARDRAIL_BOUNDS.maxLimit.label} value={draftG.maxLimit} min={50000} max={5000000} step={50000}
                onChange={(v) => setG('maxLimit', v)} />
              <NumField label={GUARDRAIL_BOUNDS.maxSingleTransaction.label} value={draftG.maxSingleTransaction} min={10000} max={1000000} step={5000}
                onChange={(v) => setG('maxSingleTransaction', v)} />
              <NumField label={GUARDRAIL_BOUNDS.maxMonthlyActions.label} value={draftG.maxMonthlyActions} min={10000} max={2000000} step={10000}
                onChange={(v) => setG('maxMonthlyActions', v)} />
            </div>
            <label className="flabel">Mandatory controls &amp; referrals</label>
            <div style={{ display: 'grid', gap: 8 }}>
              {toggleRows.map(([key, label, hint]) => (
                <label key={key} className={`check-row ${draftG[key] ? 'on' : ''}`}>
                  <input type="checkbox" checked={Boolean(draftG[key])} onChange={() => setG(key, !draftG[key] as never)} />
                  <span><span className="lbl">{label}</span><div className="hint">{hint}</div></span>
                </label>
              ))}
            </div>
          </Card>
        </div>

        {/* ---- Side panel ---- */}
        <div style={{ display: 'grid', gap: 14, position: 'sticky', top: 18 }}>
          <Card>
            <h3>Filing Actions</h3>
            {adjustments.length > 0 && (
              <div className="notice amber" style={{ margin: '10px 0' }}>
                <strong>Guardrail clamps ({adjustments.length}):</strong>
                <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                  {adjustments.slice(0, 8).map((a, i) => <li key={i}>{a}</li>)}
                </ul>
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              <Button onClick={apply} disabled={!dirty}>Apply filing to new business</Button>
              <Button  variant="outline" onClick={resetDrafts}>Reset to defaults</Button>
            </div>
            {appliedAt && <div className="notice lime" style={{ marginTop: 12 }}>✓ Filing applied at {appliedAt}. New quotes in Register &amp; Price an Agent use it immediately; bound premiums are unchanged.</div>}
            <div className="sub" style={{ marginTop: 10 }}>
              Current filing: FX €1 = RM{state.pricing.fxRateToMyr.toFixed(2)} · target LR {(state.pricing.targetLossRatio * 100).toFixed(0)}% · fast-track &gt; {eur(state.guardrails.fastTrackThreshold)} · decline ≥ {state.guardrails.declineScore} · refer ≥ {state.guardrails.referScore}.
            </div>
          </Card>

          <Card>
            <h3>Shadow Check — Existing Book Under Draft Filing</h3>
            <div className="sub" style={{ marginBottom: 10 }}>What Bind / Refer / Decline *would* say today. Bound premiums don't move; this previews renewal appetite.</div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
              <Badge variant="outline" className="paid">{shadowCounts.bind} bind</Badge>
              <Badge variant="outline" className="referred">{shadowCounts.refer} refer</Badge>
              <Badge variant="outline" className="denied">{shadowCounts.decline} decline</Badge>
            </div>
            <table className="tbl">
              <tbody>
                {shadow.map((s, i) => (
                  <tr key={i}>
                    <td>
                      <div style={{ fontWeight: 650, fontSize: 12.5 }}>{s.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--faint)' }}>{s.type}</div>
                    </td>
                    <td className="num mono" style={{ fontSize: 12 }}>{eur(s.premium)}<span style={{ color: 'var(--faint)' }}> (bound {eur(s.bound)})</span></td>
                    <td style={{ textAlign: 'right' }}>
                      <Badge variant="outline" className={`${s.decision === 'bind' ? 'paid' : s.decision === 'refer' ? 'referred' : 'denied'}`}>{s.decision}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <Card>
            <h3>Why Guardrails Have Hard Bounds</h3>
            <div className="sub" style={{ lineHeight: 1.6 }}>
              A filing is a regulated artefact: a typo shouldn't be able to set the target loss ratio to 900%,
              disable the decline threshold, or make the small-claim limit exceed the fast-track.
              Every field is clamped, cross-checked (refer &lt; decline, small &lt; fast-track), and the clamp is
              reported before applying. Same philosophy as the claims engine: <em>fast where it's safe, human where it isn't</em>.
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
