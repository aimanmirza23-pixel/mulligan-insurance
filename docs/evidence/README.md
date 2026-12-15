# Evidence — Mulligan live version

Captured from the running app at **1440 × 900** on **15 Dec 2026** against a **fresh, empty book**
(no demo data), then after registering one real agent and reporting one real claim. Every capture was
taken with the browser automation harness; the run reported **0 console errors** and **0 failed requests**.

| File | What it shows |
|---|---|
| `01-live-empty-manager.png` | First load, manager: empty book with a 3-step onboarding card, `GWP RM 0 · LR 0%`, "Reset book". No pre-loaded demo data. |
| `02-live-empty-claimant.png` | Claimant view of the same empty book — no KPI strip. |
| `03-live-register.png` | Registering a real agent (name, company, tools, controls, risk coach). |
| `04-live-manager-kpis.png` | Manager dashboard after binding: the four KPI cards (GWP, earned, claims paid, loss ratio) appear **for manager only**. |
| `05-live-claimant-no-kpis.png` | Claimant dashboard: KPI strip removed, replaced by the policyholder desk card and live book charts. |
| `06-live-incident-reported.png` | Claimant reports a RM 25,000 loss → guardrails pass → **CLM-0001 paid RM 19,378** (`STANDARD_AUTO_PAY`), visible in the live stream. |
| `07-live-manager-after-claim.png` | Manager dashboard after the claim: KPI strip updates live. |
| `08-live-claims-officer.png` | Claim Officer claims register with the real claim — and **no KPI strip** for this role either. |

## Behaviour being verified

- Empty start: `policies = claims = incidents = []` (unit test `starts with a genuinely empty book`).
- KPI strip: rendered only when `role === 'manager'` **and** the book has policies.
- Claimant flow: register → report in RM → auto-pay claim → officer/manager see it immediately.
- Persistence: `localStorage` key `mulligan-v3`, cross-tab `storage` sync.

## Reproduce

```powershell
cd mulligan
npm test          # 27/27 passing
npm run build     # clean tsc + vite build
npm run dev -- --port 5173
```

The capture script is `qa-evidence-script.mjs` in this folder.
