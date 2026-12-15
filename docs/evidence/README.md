# Evidence — Mulligan demo book

Captured from the running app at **1440 × 900** (plus a 980px breakpoint) on **15 Dec 2026**
against the **seeded demo book** — 4 agents, 15 tracked actions, 11 claims, **RM 709,896 GWP at a
97% loss ratio**. Every capture was taken with the browser automation harness; the run reported
**0 console errors** and **0 failed requests**.

| File | What it shows |
|---|---|
| `01-demo-dashboard-manager.png` | Manager desk on the demo book: four KPI cards (GWP RM 709,896 · earned RM 158,145 · paid RM 152,797 · 97% LR), the "where the book is bleeding" callout, loss ratio per agent type, incident → claim funnel, capital & reserves. |
| `02-demo-dashboard-claimant.png` | Claimant dashboard on the same live state — **no KPI strip**; policyholder desk card instead. |
| `03-demo-dashboard-officer.png` | Claim Officer dashboard — **no KPI strip** either. |
| `04-demo-claims-officer.png` | Claims register: paid / denied / referred with reason codes, MYR loss and payout columns. |
| `05-demo-claim-drawer.png` | Claim drawer: verified loss, deductible, payout, why it was referred, adjuster actions and the ordered decision trace. |
| `06-demo-agents-manager.png` | Agent portfolio: grade, declared tools, premium, loss ratio and guardrail status per policy. |
| `07-demo-rates-manager.png` | Rate filing incl. the FX field (€1 = RM5.62), bounded inputs, and the shadow check of the existing book. |
| `08-demo-safety-studio.png` | Safety Studio: customer-authored runtime guardrails with validation and a test bench. |
| `09-demo-register.png` | Register & price: tools, money reach, controls, live risk coach deltas in RM. |
| `10-demo-mobile-980.png` | 980px breakpoint: rail collapses, cards stack. |

## Behaviour being verified

- The app opens on the seeded demo book (`buildSeedState()`), not an empty state.
- **Reset demo** (top right) restores that book without a confirm dialog.
- KPI strip renders **only for the manager role** on a non-empty book; claimant and officer
  dashboards show 0 KPI strips (measured: manager 1, claimant 0, officer 0).
- Headline pill reads `GWP RM 709,896 · LR 97% · €1 = RM5.62`.
- Persistence: `localStorage` key `mulligan-v4` (bumped so older saved books are ignored),
  cross-tab `storage` sync.

## Reproduce

```powershell
cd mulligan
npm test          # 28/28 passing
npm run build     # clean tsc + vite build
npm run dev -- --port 5173
```

The capture script is `qa-evidence-script.mjs` in this folder (run it with the browser automation
harness pointed at the local dev server).
