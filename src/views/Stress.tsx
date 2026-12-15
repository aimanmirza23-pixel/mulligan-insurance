import { useMemo, useState } from 'react';
import { monteCarlo, stressMonth } from '../domain/stress';
import { eur, type PortfolioState } from '../domain/types';
import { Kpi } from '../components/ui';
import CsvLab from './CsvLab';
import { Card } from '@/components/ui/card';

interface Props { state: PortfolioState; }

export default function Stress({ state }: Props) {
  const [incidentCount, setIncidentCount] = useState(100);
  const [reinsurance, setReinsurance] = useState(false);
  const share = reinsurance ? 0.3 : 0;

  const month = useMemo(
    () => stressMonth(state.policies, 42, incidentCount, share),
    [state.policies, incidentCount, share],
  );
  const mc = useMemo(
    () => monteCarlo(state.policies, 7, 2000, share),
    [state.policies, share],
  );

  const maxHist = Math.max(1, ...mc.histogram.map((h) => h.count));
  const ruinTone = mc.ruinProbability > 2 ? 'bad' : mc.ruinProbability > 0.5 ? 'warn' : 'good';
  const monthLR = month.lossRatioMonth;

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Card style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 320px' }}>
          <h3>Stress Test — Does the Insurer Survive?</h3>
          <div className="sub">
            Left: one brutal month of <strong>{incidentCount} incidents</strong> pushed through the real claims engine (failures weighted by each agent's risk score).
            Right: a <strong>2,000-month Monte Carlo</strong> using each policy's expected frequency × severity. Ruin = a month where paid claims exceed earned premium + {eur(120000)} free capital.
          </div>
        </div>
        <div>
          <label className="flabel" style={{ marginTop: 0 }}>Incidents in the month</label>
          <input type="range" min={25} max={500} step={25} value={incidentCount} onChange={(e) => setIncidentCount(Number(e.target.value))} style={{ width: 200, accentColor: 'var(--lime)' }} />
          <div className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{incidentCount} incidents</div>
        </div>
        <label className="check-row" style={{ minWidth: 240 }}>
          <input type="checkbox" checked={reinsurance} onChange={() => setReinsurance((r) => !r)} />
          <span>
            <span className="lbl">30% quota-share reinsurance</span>
            <div className="hint">Cede 30% of premiums &amp; claims to a reinsurer. Lower ruin risk, lower margin.</div>
          </span>
        </label>
      </Card>

      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', alignItems: 'start' }}>
        <Card>
          <h3>One Bad Month · {incidentCount} Incidents (Seeded, Reproducible)</h3>
          <div className="sub" style={{ marginBottom: 12 }}>Every failure went through the same ordered rules as a live claim.</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Kpi label="Failures" value={month.failures} note={`of ${month.incidents} incidents`} tone={month.failures ? 'bad' : 'good'} />
            <Kpi label="Claims paid" value={`${month.claimsPaid} paid · ${month.denied} denied`} note={`${month.referred} referred to a human`} />
            <Kpi label="Total paid this month" value={eur(reinsurance ? month.netPaidAfterReinsurance : month.totalPaid)} tone={month.totalPaid > month.earnedPremiumMonth ? 'bad' : 'good'} note={reinsurance ? `Gross ${eur(month.totalPaid)} · 30% ceded to reinsurer` : 'Before reinsurance'} />
            <Kpi label="Earned premium (month)" value={eur(month.earnedPremiumMonth)} note={`Monthly loss ratio: ${(monthLR * 100).toFixed(0)}%${reinsurance ? ` · reinsurance cost ${eur(month.reinsuranceCost)}` : ''}`} tone={monthLR > 1 ? 'bad' : monthLR > 0.65 ? 'warn' : 'good'} />
          </div>
          <div className="bar-track" style={{ marginTop: 16, height: 14 }}>
            <div className="bar-fill" style={{ width: `${Math.min(100, (monthLR / 2) * 100)}%`, background: monthLR > 1 ? 'var(--coral)' : monthLR > 0.65 ? 'var(--amber)' : 'var(--lime)' }} />
          </div>
          <div className="sub" style={{ marginTop: 8 }}>Bar scale: 200% loss ratio. A single bad month hurts — the question is whether capital absorbs it.</div>
        </Card>

        <Card>
          <h3>Monte Carlo · 2,000 Simulated Months</h3>
          <div className="sub" style={{ marginBottom: 12 }}>Distribution of monthly loss ratios (paid ÷ earned).</div>
          <div className="histogram">
            {mc.histogram.map((h, i) => (
              <div key={i} className={`bar ${h.from >= 2 ? 'tail' : ''}`} style={{ height: `${(h.count / maxHist) * 100}%` }} title={`${(h.from * 100).toFixed(0)}%–${(h.to * 100).toFixed(0)}%: ${h.count} months`} />
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--faint)', marginTop: 6 }}>
            <span>0%</span><span>100%</span><span>200%+</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 14 }}>
            <Kpi label="Median month" value={`${(mc.p50 * 100).toFixed(0)}%`} note={`Mean ${eur(mc.meanPaid)} paid · mean LR ${(mc.meanLossRatio * 100).toFixed(0)}%`} />
            <Kpi label="Bad month (p95)" value={`${(mc.p95 * 100).toFixed(0)}%`} note={`p99 ${(mc.p99 * 100).toFixed(0)}% · worst ${(mc.worst * 100).toFixed(0)}%`} tone={mc.p95 > 2 ? 'bad' : mc.p95 > 1 ? 'warn' : 'good'} />
            <Kpi label="Ruin probability" value={`${mc.ruinProbability.toFixed(1)}%`} note={`Months where claims > earned + ${eur(120000)} free capital`} tone={ruinTone} />
            <Kpi label="Verdict" value={mc.ruinProbability < 0.5 ? 'Survives ✓' : mc.ruinProbability < 2 ? 'Tight ⚠' : 'At risk ✕'} note={reinsurance ? 'With 30% quota share protection.' : 'Try the reinsurance toggle — watch ruin fall.'} tone={ruinTone} />
          </div>
        </Card>
      </div>

      <CsvLab state={state} />

      <div className="notice blue">
        <strong>Assumptions, stated plainly:</strong> frequencies come from each declared agent's risk score and volume; severities are lognormal around the priced average severity; ~12% of losses are denied/excluded; no reinsurance unless toggled. This is a story-check on capital adequacy for the demo — a real filing would use fitted distributions and credibility weighting.
      </div>
    </div>
  );
}
