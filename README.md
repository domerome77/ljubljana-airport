# GoOpti LJU Airport Shuttle

Seat-selling web app for the shuttle vans of **Markun Borut d.o.o.** (GoOpti brand): Ljubljana Airport → any address in
Ljubljana or Bled. Passengers book shared seats or a private van without an account and pay by card / Apple Pay / Google Pay /
Revolut Pay; the airport desk sells from the same live seats; admins manage vans, departures, prices and invoices.

- **Live:** https://domerome77.github.io/ljubljana-airport/GoOpti-brnik-nov24/ (runs in demo mode until Supabase is configured)
- **Staff:** `#/admin`, `#/desk` (demo: `admin@demo` / `desk@demo`, password `demo`)

## Repository

| Path | What |
|---|---|
| `app/` | React 18 + TypeScript SPA (Vite). `src/api` backend contract + live/demo implementations, `src/domain` pricing/time rules, `src/public` passenger UI, `src/staff` admin + desk. |
| `supabase/migrations/` | Postgres schema, business functions, RLS, cron — the source of truth for every rule. |
| `supabase/functions/` | Edge Functions: Revolut checkout + webhook, emails, PDF invoices, staff actions. |
| `supabase/tests/`, `app/tests/`, `app/e2e/` | SQL (PGlite), handler, unit/component and Playwright tests. |
| `docs/` | [ARCHITECTURE](docs/ARCHITECTURE.md) · [SETUP / go-live](docs/SETUP.md) · [RUNBOOK](docs/RUNBOOK.md) · [spec](docs/spec.md) · [hardening plan](docs/hardening-plan.md) |

## Develop

Node 22.

```bash
cd app && npm ci && npm run dev          # demo mode at http://localhost:5173/ljubljana-airport/GoOpti-brnik-nov24/
```

| Command | Where | Does |
|---|---|---|
| `npm run check` | `app/` | ESLint (0 warnings) + TypeScript + Vitest with coverage floors |
| `npx playwright test` | `app/` | end-to-end booking flow (mobile + desktop) |
| `npm run check` | `supabase/` | TypeScript + SQL tests on PGlite + Edge Function handler tests with coverage floors |

CI runs all of it (plus a Deno type-check of the functions) on every push to `main` and every pull request; only a green `main` deploys the site.
Database and Edge Function changes are deployed by hand after CI is green (see SETUP).

## Conventions

- **Rules live in the database.** The UI never decides prices or availability; `MockApi` mirrors the SQL only for demo mode.
  Change a rule in SQL **and** `MockApi`, with a test on each side (`app/src/domain/vectors.json` pins pricing for both).
- **Test first** for every behaviour change; a bug fix starts with a failing test.
- **Secrets never in code, git or the browser** — only Supabase secrets (see SETUP). The anon key is public by design.
- Applied migrations are never edited; add a new numbered migration.
- Times are stored in UTC and shown in Europe/Ljubljana; money is EUR with 2 decimals, VAT included in prices.
