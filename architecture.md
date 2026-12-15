# Mulligan — Architecture

Mulligan is a single-page insurance system for AI agents: quote a risk, bind a
policy, ingest incidents, decide claims by ordered rules, and report the book.
It is deliberately built as a **pure domain core with a thin UI shell** — all
insurance logic lives in framework-free TypeScript modules that are unit-tested
without a browser, and the React layer only renders state and forwards events.

```mermaid
flowchart LR
  subgraph UI["React UI (src/views)"]
    D[Dashboard] R[Register & pricing] F[Incident feed]
    C[Claims] A[Agents] S[Stress test] G[Rates & guardrails]
  end
  APP[App.tsx<br/>state + persistence]
  subgraph CORE["Pure domain core (src/domain)"]
    U[underwriting<br/>score + premium waterfall] RT[rates<br/>filing + guardrails]
    CL[claims<br/>decision engine] IN[incidents<br/>RNG + templates]
    GR[guardrails<br/>runtime engine] CV[csv<br/>import test lab]
    EX[extract<br/>injection-safe parser] ST[stress<br/>Monte Carlo] SD[seed]
  end
  LS[(localStorage<br/>PortfolioState)]
  D & R & F & C & A & S & G --> APP
  APP --> U & CL & IN & ST & GR & CV
  U --> RT
  CV --> GR & CL
  APP <--> LS
  SD --> APP
```

## Design principles

1. **The domain is the product.** `src/domain/*` has no React/DOM imports.
   Pricing, guardrails, claim decisions, incident generation and stress
   modelling are pure functions of their inputs — reproducible and testable.
2. **Bound business is immutable history.** A `Policy` stores the `Quote` it
   was bound at. Later rate filings never rewrite in-force premiums; dashboard
   aggregates always read bound quotes.
3. **Every automated decision explains itself.** Quotes carry a factor list and
   a premium waterfall; claims carry an ordered trace and a reason code.
4. **Editability with hard bounds.** Rates are user-editable, but every field
   has min/max bounds, cross-field checks, and clamping that is *reported*
   before applying (see Guardrails).
5. **Untrusted prose is data, never instructions.** Free-text descriptions are
   parsed for risk clues only; pricing inputs come from structured fields.
6. **Deterministic by default.** All randomness (demo queue order, incidents,
   stress test, Monte Carlo) runs off seeded RNGs, so the demo and tests are
   reproducible offline.
7. **One live book, three desks.** Claimant, Claim Officer and Manager are
   views over the *same* `PortfolioState`: role switching filters navigation
   and gates actions (claimants register/report/submit evidence; officers
   decide referred claims and run tests; managers own the filing and pending
   approvals). Every mutation flows through App handlers into shared state, so
   all views update instantly — and a `storage`-event listener syncs across
   browser tabs live. No per-role copies exist to drift apart.
8. **Money is MYR at a filing FX rate.** Amounts are stored in EUR-base units;
   every display converts with `PricingConfig.fxRateToMyr` (default €1 =
   RM5.62, bounded 3–8, manager-editable). Changing the rate reprices nothing
   internally — loss ratios are invariant — but every RM figure updates live.
   User-entered MYR (claimant incident reports) converts back via `myrToBase`.
9. **Guardrails prevent; insurance covers what gets through.** Customer-authored
   runtime rules evaluate every proposed action *before* execution
   (allow/block/escalate, audited, fail-closed). Blocked actions never execute
   and never claim; bypassed actions are recorded and flow into claims.

## Module map

| Module | Responsibility | Key exports |
|---|---|---|
| `domain/types.ts` | Shared data model: applications, quotes, policies, incidents, claims, filings | `AgentApplication`, `Quote`, `Policy`, `Incident`, `Claim`, `PricingConfig`, `GuardrailsConfig` |
| `domain/rates.ts` | The rate filing: defaults, bounds, validation/clamping, guardrail evaluation | `DEFAULT_PRICING`, `DEFAULT_GUARDRAILS`, `validatePricing`, `validateGuardrails`, `evaluateGuardrails` |
| `domain/underwriting.ts` | Risk score (0–100 + grade A–E) and premium waterfall from a filing | `quote(app, pricing, guardrails)`, `controlDelta` (risk coach) |
| `domain/claims.ts` | Ordered claim decision engine + human adjuster decisions | `decideClaim(...)`, `humanDecide(...)` |
| `domain/guardrails.ts` | Runtime guardrail engine (pre-execution allow/block/escalate), rule validation, recommended sets, effective controls | `evaluateGuardrails`, `validateRuleSet`, `recommendedRules`, `effectiveControls` |
| `domain/csv.ts` | CSV parser/validator + sandboxed with/without-guardrails analysis, sample & template | `parseCsv`, `runCsv`, `resultsToCsv` |
| `domain/incidents.ts` | Seeded RNG, curated demo queue, random incident generator | `mulberry32`, `demoQueue`, `randomIncident` |
| `domain/extract.ts` | Deterministic stand-in for an LLM risk extractor; injection quarantine | `extractFromDescription` |
| `domain/stress.ts` | 100-incident month through the claims engine; 2,000-run Monte Carlo | `stressMonth`, `monteCarlo` |
| `App.tsx` (roles) | Role switcher + per-role nav/actions; pending-approval queue (`Policy.status: 'pending'`), evidence resubmission re-decision, cross-tab `storage` sync, FX application | `ROLE_VIEWS`, `resubmitEvidence`, `approvePolicy` |
| `domain/seed.ts` | `buildSeedState()` — the demo book (4 policies, 15 actions, 11 claims); `buildEmptyState()` — optional clean start | `buildSeedState`, `buildEmptyState` |
| `lib/metrics.ts` | Portfolio aggregation (per-type GWP/earned/paid/loss ratio, totals) | `perType`, `totals`, `earnedFor` |
| `views/*` | One screen per job (Dashboard, Register, Feed, Claims, Agents, Stress, Rates) | — |
| `App.tsx` | Composition root: holds `PortfolioState`, routes views, persists, applies filings, feeds incidents into claims | — |

## Data model

- **`AgentApplication`** — the structured declaration: agent type, tools,
  monthly actions, largest transaction, autonomy, approval threshold, data
  sensitivity, controls, safety rules, limit, deductible. This (and only this)
  is a pricing input.
- **`PricingConfig`** (the filing) — target loss ratio, volatility loads,
  policy fee/minimum premium, per-type base rates & severity %, type base
  points, tool severity add-ons, control credits. Defaults reproduce the
  original calibration exactly.
- **`GuardrailsConfig`** — decline/refer score thresholds, claims authority
  thresholds (fast-track, small-claim), appetite caps (premium, limit, single
  transaction, volume), mandatory-control toggles, high-risk deductible rule.
- **`Quote`** — risk score, grade, itemised factors, waterfall lines, expected
  claims/severity, plus `guardrailChecks[]` and the overall
  `underwritingDecision` (`bind | refer | decline`).
- **`Policy`** — application + bound quote snapshot + status + inception age.
- **`Incident`** — observed agent action/failure with evidence checklist,
  declared-tool and excluded-peril flags.
- **`Claim`** — loss, deductible, payout, status, decision kind, reason code,
  plain-English reason, and the ordered `trace[]` of rule outcomes.
- **`GuardrailRule`** — one customer-authored template rule: kind (amount cap,
  approval threshold, velocity, duplicate fingerprint, idempotency, recipient
  allow/blocklist, data scope, freeze window, dual approval, PII/secrets/
  injection blocks, audit-required, kill switch), category (safety/security),
  trigger action (block/escalate), tool scope, typed parameters. No arbitrary
  code or user regex — ever.
- **`AgentAction` / `GuardrailVerdict` / `GuardrailEvent`** — a proposed action,
  its ordered evaluation audit, and the persisted outcome (blocked /
  escalated-pending / released / bypassed) with prevented amount. Escalated
  live events carry the held `Incident` for release/block handling.
- **`PortfolioState`** — policies, incidents, claims, capital buffer, sequence
  counters, and the active `pricing` + `guardrails` filings. Persisted whole
  to `localStorage` (key `mulligan-v1`); older saves are migrated by filling
  filing defaults.

## Core flows

### 1. Register → price → bind (or refer / decline)

```mermaid
sequenceDiagram
  participant U as User
  participant V as Register view
  participant Q as quote()
  participant G as evaluateGuardrails()
  U->>V: structured declaration (+ optional prose)
  V->>Q: quote(app, filing, guardrails)
  Q->>Q: risk factors − control credits → score/grade
  Q->>Q: frequency × severity → expected loss → waterfall → premium
  Q->>G: score/premium + declaration
  G-->>V: checks[] + Bind / Refer / Decline
  alt Decline (any fail)
    V-->>U: bind disabled, failing guardrails shown
  else Refer (any warn)
    V-->>U: "Bind with senior approval" (recorded)
  else Bind
    V->>U: bind → Policy stores the quote snapshot
  end
```

The optional prose path runs `extractFromDescription` in parallel: detected
tools are *suggested* chips the user must tick into the structured form;
instruction-like text is quarantined and surfaced. It can never write directly
into pricing inputs.

### 2. Incident → Claim → Decision

Every proposed action first passes the **runtime guardrail engine** (flow 5):
blocked actions never execute (no claim, prevented amount recorded),
escalated actions are held for a human release/block decision in the feed,
and allowed/bypassed failures auto-open a claim. Fine actions pass through
with no claim. The claims engine then applies ordered rules, first decisive
rule wins, each appending a trace step:

| # | Rule | Fail outcome |
|---|---|---|
| 1 | Active policy exists | Deny `NO_POLICY` |
| 2 | Tool was declared | Deny `UNDECLARED_TOOL` |
| 3 | Peril is covered (fines/intentional excluded) | Deny `EXCLUDED_PERIL` |
| 4 | Evidence complete | Refer `EVIDENCE_INCOMPLETE` |
| 5 | Loss exceeds deductible | Deny `BELOW_DEDUCTIBLE` |
| 6 | < 3rd same-cause loss | Refer `RECURRENCE_REVIEW` |
| 7 | Loss > filing fast-track threshold (default €10,000) | **Auto-pay** `FAST_TRACK_LARGE_LOSS` |
| 8 | Loss ≤ small-claim threshold (default €1,000) | **Auto-pay** `SMALL_AUTO_PAY` |
| 9 | Otherwise (verified, in-limit) | **Auto-pay** `STANDARD_AUTO_PAY`; aggregate cap may make it `paid_partial` |

Payout = `min(loss − deductible, remaining aggregate limit)`. Referred claims
are decided by a human (`humanDecide`) who approves/denies into the same trace.
Claim thresholds come from the active guardrails filing at decision time.

### 3. Changing rates (filing lifecycle)

1. Draft edits in **Rates & guardrails** (premium rates, per-type frequency/
   severity, tool add-ons, control credits, guardrail thresholds/toggles).
2. `validatePricing` / `validateGuardrails` clamp every field to bounds and
   run cross-checks (refer < decline; small-claim < fast-track). Clamps are
   listed in the UI before applying — nothing changes silently.
3. A **shadow check** re-quotes the existing book under the draft filing and
   previews Bind/Refer/Decline per policy (bound premiums untouched).
4. **Apply** stores the filing in `PortfolioState`. New quotes and claim
   decisions use it immediately; in-force policies keep bound quotes (new
   business only, like a real filing). Reset-to-defaults restores the shipped
   calibration.

### 4. Stress test

`stressMonth` pushes N incidents (volume-weighted, risk-weighted failure
probability) through the real `decideClaim`. `monteCarlo` simulates 2,000
months from each bound policy's priced frequency/severity (lognormal
severities, ~12% denied share, deductible/limit applied) and reports the
monthly loss-ratio distribution and ruin probability vs free capital,
optionally net of a 30% quota-share reinsurance cession.

### 5. Runtime guardrails & Safety Studio

Guardrail evaluation order: bypass flag (recorded, executes unchecked) →
suspended-policy kill switch → deny-by-default tool allowlist (system) →
customer rules in stored order (each: scope check, typed condition, first
trigger wins). Evaluation errors **fail closed** (block). Every verdict
carries an audit trail of per-rule pass/trigger/skip outcomes.

Customers author rules per agent in **Safety Studio** (and can enforce the
recommended set at registration): template palette → parameters → static
validation (empty allowlists, unreachable caps, scope contradictions, 20-rule
cap) → test bench against the *draft* → save (going forward only; bound
premiums untouched). Enforceable rules map to effective controls
(`effectiveControls`), so e.g. an idempotency rule satisfies the mandatory
money-movement control at quote/renewal without double-counting credits —
control points still price once, via the score. Per-agent effectiveness
(blocked €, escalations, bypasses) surfaces on the Dashboard, Agents and
Safety Studio.

### 6. CSV import test lab

`domain/csv.ts` parses CSV locally (RFC-4180 quoting/BOM/CRLF, 5 MB /
50,000-row caps, formula-injection-safe export). Rows are `action` (guardrail-
eligible; failures determined by failure peril or `label=bad`) or `incident`
(already happened — straight to claims). Header aliases are accepted; invalid
rows produce per-line errors and are skipped, never silently dropped. The lab
runs the same file twice — with and without guardrails — reporting blocked/
held/prevented amounts, claims paid, loss ratio, and precision/recall on
labelled rows. Runs are sandboxed (run-local claim history; portfolio
untouched). Sample and template CSVs ship in `csv.ts`.

## Rates & guardrails catalogue

Defaults below ship with the app; bounds are enforced by `rates.ts`.

| Rate | Default | Bounds | Effect |
|---|---|---|---|
| Target loss ratio | 65% | 30–85% | Gross-up divisor for expected loss → premium |
| Volatility load / high-risk | 12% / 25% | 0–50% / 0–75% | Uncertainty load (high-risk at score ≥ 70) |
| Policy fee / minimum premium | €450 / €1,800 | €0–5,000 / €500–10,000 | Fixed premium components |
| Base rate per 1,000 actions | 0.004–0.02 by type | 0.0005–0.2 | Failure frequency |
| Severity % of max transaction | 3–22% by type | 0.5–60% | Average claim size driver |
| Tool severity add-ons | €500–€5,500 | €0–30,000 | Severity of money/delete/code/bulk/email tools |
| Control credits | 2–5 pts each | 0–12 pts | Risk-score reduction (risk coach) |

| Guardrail | Default | Action |
|---|---|---|
| Risk score ≥ 90 | Decline | Below appetite |
| Risk score ≥ 75 | Refer | Senior approval |
| Money tool without idempotency keys | Decline | Mandatory control |
| Delete tool without dual approval | Decline | Mandatory control |
| Delete tool without rollback (if enabled) | Refer | Restore path required |
| Autonomous + (money or delete) | Refer | Senior review |
| Score ≥ 65 with deductible < €500 | Refer | Skin-in-the-game rule |
| Single transaction > €250,000 | Decline | Reach above appetite |
| Limit > €1,000,000 | Decline | Capacity above appetite |
| Premium > €150,000/yr or volume > 500k/mo | Refer | Single-risk appetite |
| Claims: loss > €10,000 (verified) | Auto-pay | Fast-track authority |
| Claims: loss ≤ €1,000 (verified) | Auto-pay | Small-claim authority |

Runtime guardrail kinds (Safety Studio): `amountCap`, `approvalThreshold`,
`velocity`, `duplicateFingerprint`, `freezeWindow`, `dualApproval`,
`dataScope`, `killSwitch` (safety); `idempotencyRequired`,
`recipientAllowlist`, `recipientBlocklist`, `piiBlock`, `secretsBlock`,
`injectionBlock`, `auditRequired` (security) — each Block or Escalate,
scoped per tool, plus the system deny-by-default tool allowlist.

## Security model

- **Prompt-injection resistance by construction:** prose never reaches the
  pricer. The extractor returns a fixed JSON schema; instruction-like patterns
  are quarantined and displayed; suggestions require human confirmation into
  structured fields. A real LLM can replace the extractor behind the same
  schema without weakening the property.
- **Bounded configuration:** no rate can be filed outside its bounds;
  cross-field inconsistencies are corrected and reported, not hidden.
- **Fail-closed decisions:** missing evidence refers (never auto-pays);
  undeclared tools and excluded perils deny; limits cap payouts. Runtime
  guardrails fail closed too: a rule that errors blocks the action.
- **Rule safety:** customer rules are typed templates — no `eval`, no
  user-supplied regex (injection patterns are a fixed system list); rule sets
  are capped at 20, statically validated, and saves are audited by version.
- **CSV safety:** local parsing only, size/row caps, per-row validation
  errors surfaced, spreadsheet formula injection neutralised on export.
- **No secrets, no network calls** in the demo build; all data is synthetic
  and stored locally.

## Persistence & deployment

State is a single serialisable `PortfolioState` in `localStorage` (key
`mulligan-v5`), saved on every change. The app starts from the seeded demo book
(`buildSeedState()`: 4 policies, 15 tracked actions, 11 claims) and **Reset demo**
restores exactly that; `buildEmptyState()` remains available for a clean start but
is not the default. The production build
(`npm run build`) emits static assets with a relative base path, published to
GitHub Pages (`gh-pages` branch) — no server required.

## Testing

`src/domain/regressions.test.ts` (Vitest, 15 tests) pins previously fixed bugs.
`src/domain/engine.test.ts` (Vitest, 28 tests) covers: demo-book start, bounded scores/premiums,
pricing monotonicity in exposure, risk-coach deltas, target-LR repricing,
clamp behaviour of invalid filings, underwriting guardrail decline/refer rules,
custom claim thresholds, seed-book integrity, every claims-engine branch
(fast-track, evidence referral, undeclared tool, excluded peril, no policy,
limit exhaustion), the curated €18,400 bypass demo event, runtime guardrail
blocking/escalation/bypass, effective-controls satisfying mandatory checks,
rule-set validation, CSV parsing/validation and the with/without-guardrails
comparison, and injection quarantine.

## Production evolution (what stays, what changes)

The domain core is designed to be lifted into services unchanged:

- **Policy admin service** — filing versioning with effective dating in a
  database (today: `PricingConfig` in localStorage), bound-quote snapshots.
- **Telemetry ingestion** — agent action streams onto a queue; the incident
  generator becomes a normaliser mapping real tool calls to `Incident`s.
- **Claims service** — the same `decideClaim` behind an API, with an
  append-only audit store for traces (today: the claim object + JSON export).
- **Evidence vault** — uploaded logs/snapshots backing the checklist booleans.
- **Identity & roles** — adjuster/underwriter RBAC; senior-approval workflow
  for Refer outcomes; segregation between filing editors and binders.
- **Model risk** — the extractor behind the injection schema becomes a real
  LLM call with structured-output validation; pricing still reads only
  structured fields.

## Known limitations

- Calibration is illustrative, not fitted to real loss data; seeded claim
  amounts are scaled to each agent's earned premium to tell a coherent
  underwriting story.
- Single-browser state: no concurrency, auth, or multi-device sync.
- Monte Carlo severities are lognormal approximations; a filing would use
  fitted distributions and credibility weighting.
