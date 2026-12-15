# Security Review

## Summary

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟡 MEDIUM | src/App.tsx | 90-96, 102-122, 350-354 | Authentication and authorization are absent; the role is an editable browser value persisted in localStorage and UI role checks are not security boundaries. | 10/10 |

## Database and Storage

The application has no backend database or SQL. It uses browser `localStorage` for persistence:

- The role is stored under `mulligan-role` and defaults to `manager` if the stored value is invalid.
- The full `PortfolioState` is stored under `mulligan-v1`.
- Other browser tabs synchronize state through `StorageEvent`.
- The production build is static Vite/GitHub Pages output and has no server.

No SQL driver, ORM, database client, or authentication library is declared in `package.json`.

## SQL Injection

SQL injection is not applicable to the current implementation. The repository has no SQL queries or database sinks, and CSV input is parsed and processed locally rather than used to construct SQL.

Existing safeguards include:

- A 5 MB CSV size limit and 50,000-row limit.
- Typed CSV parsing and tool allowlists.
- A deny-by-default runtime tool allowlist.
- Quarantine of instruction-like free text.
- Pricing values clamped to configured bounds.
- Customer guardrail rules implemented as typed templates rather than arbitrary code or regular expressions.

## Confirmed Finding

### 1. Client-side role controls are not authorization

`src/App.tsx` loads the role from `localStorage`, persists it, and exposes role-switching controls. `src/views/Agents.tsx` and `src/views/Claims.tsx` use that value to display approval, rejection, suspension, pricing, and claim-decision actions.

This is suitable for a demo but not a security boundary. A local user or same-origin script can change the role or persisted JSON and alter policies, claims, prices, guardrails, and approval outcomes.

**Recommendations**

1. Deploy this only as a demo until a real backend is added.
2. Add authenticated server-side APIs and role-based authorization for every mutation.
3. Replace mutable browser state with a server database and append-only audit records.
4. Validate and version persisted state and audit every approval and policy change.
5. Add secure session, CSRF, and security-header controls in the production deployment.
