# AI Journal — Mulligan

**Project:** Mulligan — an insurance company for AI agents.
**Event:** Hackathon build, 15 Dec 2026.
**Live demo:** https://aimanmirza23-pixel.github.io/mulligan-insurance/
**Source:** https://github.com/aimanmirza23-pixel/mulligan-insurance (private working copy in `mulligan/`)

This journal records the prompts given to the AI coding agent, what the agent did with each one, the
decisions made along the way, and the evidence that the result works.

---

## 1. What Mulligan is

An insurance product for companies that deploy autonomous AI agents. You declare what an agent does,
which tools it can touch (money, email, bulk email, delete, code, CRM), how autonomous it is, and
which safety controls are actually in place. Mulligan scores the risk, prices an annual premium, and
binds cover. It then runs a runtime guardrail engine that **prevents** the expensive mistakes *before*
they execute, and a claims engine that **pays** verified losses that still get through — recording an
ordered, auditable reason for every decision.

The demo runs three roles over one live book of business: **Claimant / Policyholder**, **Claim Officer**
and **Manager**. All money is displayed in **MYR** at a manager-editable filing FX rate.

---

## 2. Prompt log

| # | Prompt (as given) | Interpretation | What was produced |
|---|---|---|---|
| 1 | Build an insurance for AI agents: register an agent (tools, money reach, human checks, safety rules) → risk score + premium; a simulated incident feed; automatic claims with recorded reasons (e.g. loss > €10,000 auto-pays); a dashboard of premiums, claims paid and loss ratio per agent type. | Full product, not a mock-up. Deterministic domain logic, explainable pricing and claim decisions. | Vite + React 19 + TypeScript app with `domain/` modules (underwriting, claims, incidents, rates, guardrails, stress), 8 views, 23 unit tests to start. |
| 2 | Add runtime safety & security guardrails for the insured agent, not just underwriting guardrails. | Guardrails must act on the action *before* execution — block, escalate or allow — and be audited. | `domain/guardrails.ts` runtime engine (fail-closed, ordered rules), guardrail events, incident-feed integration, Safety Studio view. |
| 3 | Make guardrail rules customer-customisable per agent. | Policyholders author enforceable rules per policy; validate them; test actions against them. | Safety Studio authoring + validation + test bench; rules saved per policy without repricing the bound premium. |
| 4 | Add a stress test with CSV data import. | Let the user test their own action/incident data, with and without guardrails. | `domain/csv.ts` parser + `runCsv`, CSV lab inside Stress view, sample + template downloads, validation errors surfaced. |
| 5 | Build the full version: Claimant, Claim Officer and Manager with their own views and **live updates** — enter information in one view and it updates in the others. Do money in MYR. | Role-based UX over a single shared state; cross-view and cross-tab sync; currency conversion at display. | `Role` state + `ROLE_VIEWS`, role-gated navigation and actions, pending-approval workflow, evidence resubmission re-decision, `storage` event cross-tab sync, MYR display via `PricingConfig.fxRateToMyr` (€1 = RM5.62, bounded 3–8, manager-editable). |
| 6 | Where can I view it? | Give the user a live URL and local run instructions. | Published to GitHub Pages; instructions for `npm run dev`. |
| 7 | Which agent can I use to improve the frontend into something that looks clean and professional, like an insurance company? | Design direction + execution plan + choice of executor. | Design audit, institutional light direction, executor options; user chose light institutional, tokens/type/icons/chrome scope, and a general subagent. |
| 8 | Build it. | Execute the re-skin. | New design tokens, Source Serif 4 headings, hand-rolled SVG icon set, reworked rail and topbar role switcher; all logic untouched. 26/26 tests, browser-QA'd, committed and published. |
| 9 | For the demo, simplify to key functions, especially the database. Provide AI Journal.md of the prompts and process. Update other files if needed and the evidence. Don't push yet. | Shrink the seeded book to a legible demo; document the prompt/process trail; assemble evidence; keep it local. | Seed reduced to 4 agents / 15 tracked actions / 11 claims preserving every decision path and loss-ratio story; storage key bumped to `mulligan-v2`; this journal; `docs/evidence/`; docs refreshed; local commit only. |
| 10 | Remove demo version and implement real live version where I can begin testing in real time. In claimant view remove the KPI cards (the four cards in the screenshot) for claimant and claim officer. Then push to GitHub for the previous prompt and current. | Replace the pre-loaded demo book with a genuine empty start; gate the KPI strip to the manager role; publish everything. | `buildEmptyState()` becomes the app's initial/reset state (seed kept only as a test fixture), storage key `mulligan-v3`, "Reset book" with confirmation, empty-state onboarding, claimant/officer dashboards without the KPI strip, 27/27 tests, evidence recaptured, pushed. |
| 11 | I want the demo back | Put the seeded demo book back as the starting state and the reset target; keep the manager-only KPI strip from prompt 10. | Initial state = `buildSeedState()` (4 agents, 15 actions, 11 claims, RM 709,896 GWP / 97% LR), "Reset demo" restores it, storage key `mulligan-v4`, 28/28 tests, evidence re-captured, pushed and redeployed. |

---

## 3. Process timeline

1. **Domain first.** Built the pricing and claims engines as pure functions before any UI: bounded risk
   score, explainable premium waterfall, ordered claim rules (active policy → declared tool → covered
   peril → evidence → deductible → recurrence → fast-track → small claim → limit).
2. **Incident feed.** Curated demo queue + random incidents weighted by declared risk, so the demo tells
   a repeatable story (a €18,400 duplicate refund auto-pays; a wrong-list email escalates).
3. **Runtime guardrails.** Added a prevent-before-execute engine with Block / Escalate / Allow,
   fail-closed defaults, per-policy rule sets, and a live "prevented losses" counter.
4. **Customer guardrails + CSV lab.** Authored per-policy rules, validation, a test bench, and a CSV
   import that compares paid losses with and without guardrails.
5. **Roles + live state.** One `PortfolioState`, three role views, gated actions, pending approvals,
   evidence resubmission, and `storage`-event cross-tab sync. Currency switched to MYR at a filing rate.
6. **Professional re-skin.** Replaced the dark "trading terminal" look with an institutional light
   system: navy/off-white palette, serif display headings, tabular figures, SVG line icons, grouped rail.
7. **Demo simplification.** Trimmed the seeded database to the four agents that carry the story, then
   re-ran tests and rebuilt.

---

## 4. Key decisions

| Decision | Why |
|---|---|
| Pure TypeScript domain modules, no framework in the logic | Testable, deterministic, explains itself; UI is a thin shell. |
| Deterministic extractor with optional LLM adapter | Demo must never depend on network/model availability; injection-safe by design. |
| Guardrails fail closed (Block / Escalate / Allow) | A safety feature that fails open is not a safety feature. |
| Insurance pays *bypasses* — the €18,400 demo refund is a deliberate bypass | Shows the product's core thesis: guardrails prevent, insurance covers the residual. |
| Rates are a bounded, editable "filing" | Underwriting needs governance: clamp out-of-range inputs and report every adjustment. |
| Amounts stored in EUR-base, displayed in MYR at a filing FX rate | One internal unit keeps loss ratios invariant; the rate is a display policy, editable by the manager. |
| One shared state, role-gated views (not per-role copies) | "Live updates" is only credible if there is exactly one source of truth. |
| `localStorage` persistence + cross-tab `storage` listener | Zero backend for a hackathon, but two tabs demonstrate real live sync. |
| No chart library | Small bundle; the bars and histograms are plain CSS and readable. |
| Institutional light design (navy, off-white, serif, SVG icons) | The target buyer is an insurer/CFO, not a crypto trader. |

---

## 5. The demo book (current starting state)

The seeded "database" is deliberately small — **4 agents / 15 tracked actions / 11 claims** — one
agent per story, so every decision path is visible without scrolling:

| Agent | Type | Story it carries |
|---|---|---|
| Nova Support Agent | Customer support | Clean actions + small goodwill claims; 29% loss ratio (profitable). |
| RefundFlow Agent | Refunds & billing | Duplicate refunds and wrong recipients; 61% loss ratio; host of the big demo claim. |
| DataOps ETL Agent | Data operations | Accidental deletion + an **undeclared script** (denied) + a **referred** claim; 135% loss ratio (the "bleeding" segment). |
| CampaignComms Agent | Comms & marketing | Wrong-list sends; **referred** claim; 126% loss ratio; guardrail escalation demo. |

Also changed in that pass:
- Storage key is now `mulligan-v4` (v2 for the first simplified book, v3 for the empty-start
  experiment, v4 for the restored demo), so an old browser save cannot override the demo book.
- Tests assert the 4-agent demo book and that `buildEmptyState()` still works.
- Guardrail seed events trimmed to three (block, block, escalate→released).

Loss-ratio story is preserved because each agent's paid-claim shares still sum to 1.0 of its target
paid-claims budget: 29% support, 61% refunds, 135% data-ops, 126% comms.

---

## 6. Verification & evidence

- **Unit tests:** `npm test` → **28/28 passing** (demo-book start, empty book, underwriting
  monotonicity, claim rules, fast-track, evidence referral, denials, limit cap, rate clamping,
  guardrail verdicts, CSV reduction, FX, pending policies, injection quarantine).
- **Build:** `npm run build` → clean `tsc -b` + Vite build, no TypeScript errors.
- **Browser QA:** 10 captures across all three roles at 1440px plus the 980px breakpoint, with
  **zero console errors and zero failed requests**; KPI-strip counts measured per role.
- **Live:** GitHub Pages status `built`; page opens on the demo book (`GWP RM 709,896 · LR 97%`).

Evidence images are in [`docs/evidence/`](docs/evidence/) with an index in
[`docs/evidence/README.md`](docs/evidence/README.md).

---

## 8. Live-version detour (superseded by §9)

> Kept for the record. Between prompts 10 and 11 the app started from an empty book. Prompt 11
> restored the demo book; the KPI-strip gating introduced here is still in place.

The app briefly shipped without demo data: first load and **Reset book** started from
`buildEmptyState()` — zero policies, claims, incidents and guardrail events. Changes from that pass
that survive:

- **Onboarding:** an empty book shows a three-step card (register → report → work the claim) with
  role-appropriate buttons, instead of empty charts.
- **KPI strip is manager-only:** the four cards (Gross written premium, Earned premium, Claims paid,
  Loss ratio) render only for `role === 'manager'` on a non-empty book. Claimant and Claim Officer
  dashboards show their desk view without it.
- **Real-data details:** "Largest single transaction" is computed from the book's declared maximum
  transaction instead of a hard-coded figure; claimant incident reporting tells you to register an
  agent first when there is no active policy.

## 9. Demo restored (current)

Prompt 11 asked for the demo back. The app starts from the seeded 4-agent book again and **Reset
demo** restores it; the manager-only KPI strip stays.

- **Initial state:** `buildSeedState()` — 4 policies, 15 tracked actions, 11 claims, RM 709,896 GWP at
  a 97% loss ratio (data-ops 135%, comms 126%, refunds 61%, support 29%).
- **Reset demo:** the top-right button restores the seeded book instantly (no confirm, no data loss
  risk since it is a demo rebuild). `buildEmptyState()` remains exported for a clean start but is no
  longer the default.
- **Storage key `mulligan-v4`:** bumped so a browser still holding the empty v3 book (or an older
  demo) loads the restored demo book instead of stale state.
- **Tests:** new `demo book` describe block asserts 4 policies with claims/incidents and that
  `buildEmptyState()` still produces a clean book. **28/28 passing.**
- **Verified in-browser:** headline pill `GWP RM 709,896 · LR 97% · €1 = RM5.62`; KPI strips
  measured manager **1**, claimant **0**, officer **0**; claim drawer, rates, Safety Studio and
  980px breakpoint re-captured. 0 console errors, 0 failed requests.

## 10. Known limits

- Data is synthetic and the "insurer" has no backend: state lives in `localStorage`.
- The LLM extractor adapter is optional and off by default; the deterministic extractor is the demo path.
- FX conversion is display-only; the stored book remains EUR-base so loss ratios never move.
- The three roles are UX personas on one client, not authenticated users.
