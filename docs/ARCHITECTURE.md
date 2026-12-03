# Architecture

Seat-selling app for the vans of **Markun Borut d.o.o.** (GoOpti brand) from Ljubljana Airport (LJU) to any address in
Ljubljana or Bled. Passengers book online without an account; the airport desk sells from the same live inventory.

## Components

```mermaid
flowchart LR
  P[Passenger browser] -->|static SPA| GH[GitHub Pages]
  S[Staff browser<br/>#/admin, #/desk] -->|static SPA| GH
  P -->|RPC: list_departures, quote, hold_seats,<br/>get_booking_public, payment_status| DB[(Supabase Postgres<br/>business rules + RLS)]
  S -->|Supabase Auth + RPC / RLS reads| DB
  P -->|create-checkout| EF[Edge Functions]
  S -->|staff-actions| EF
  EF -->|service role| DB
  EF -->|orders| RV[Revolut Merchant API]
  RV -->|signed webhook ORDER_COMPLETED| EF
  EF -->|emails + PDF invoices| RS[Resend]
```

| Layer | Where | Responsibility |
|---|---|---|
| SPA | `app/` (Vite, React 18, TypeScript, HashRouter) | Passenger landing + checkout, ticket page, admin, desk. No business rules — everything goes through `Api`. |
| `Api` interface | `app/src/api/Api.ts` | Contract of every operation. `SupabaseApi` (live) and `MockApi` (demo, browser-only) implement it. |
| Domain | `app/src/domain/` | Pricing, availability, Ljubljana time. `vectors.json` pins pricing; both TS and SQL tests assert it. |
| Database | `supabase/migrations/0001–0004` | Schema, all business rules as `SECURITY DEFINER` functions with fixed `search_path`, RLS + explicit grants, pg_cron hold expiry. |
| Edge Functions | `supabase/functions/` | Anything needing a secret: Revolut orders + webhook, emails, PDFs, staff invites. Logic in `_shared/handlers.ts` (dependency-injected, unit-tested); `deps.ts` wires real services. |

**Demo mode:** without `VITE_SUPABASE_URL` the SPA uses `MockApi` (localStorage, simulated payment page, reseeded daily).
`MockApi` mirrors the SQL rules; when changing a rule, change both and add a test on each side.

## Booking lifecycle

```mermaid
stateDiagram-v2
  [*] --> held: hold_seats (web) — seats reserved for holdMinutes
  held --> paid: webhook, order verified, seats still free
  held --> expired: hold time over (pg_cron / on read)
  expired --> paid: late webhook and seats still free
  expired --> paid_overbooked: late webhook, seats gone
  held --> paid_overbooked: departure/booking cancelled meanwhile
  [*] --> paid: desk_book (cash / card terminal)
  paid --> cancelled: admin cancel → credit note
  paid_overbooked --> paid: admin moves it to another departure
```

Seat count of a departure = capacity − blocked − (paid + paid_overbooked + active holds). A private booking takes all seats.
Holds, `save_departure` and `mark_paid` lock the **departure row first** (`FOR UPDATE`), then the booking; `mark_paid` re-locks if the
booking was moved meanwhile. `move_booking` locks the booking, then the target departure, and `cancel_booking` only the booking —
these combinations were checked for deadlocks; keep departure → booking order in new code.

## Payment flow

1. `hold_seats` (anon) validates input, locks the departure, prices the booking on the server and holds the seats.
2. `create-checkout` (Edge, public) refuses if online payments are off or < 2 min of hold remain; creates a Revolut order for the
   **database amount** and stores it with `claim_revolut_order` (first writer wins — a parallel second order is cancelled at Revolut).
   The browser is redirected to Revolut's hosted page (card, Apple Pay, Google Pay, Revolut Pay).
3. Revolut calls `revolut-webhook`. The function:
   - verifies the HMAC signature (`v1.{timestamp}.{raw body}`, 5-minute window, constant-time compare);
   - finds the booking by order id (fallback: booking reference);
   - **re-reads the order from Revolut** and requires `state=completed`, `currency=EUR`, `amount = booking amount`;
   - flags a different completed order on an already-paid booking as a **duplicate payment**;
   - calls `mark_paid` (service role only, idempotent) → `paid` or `paid_overbooked`, issues the invoice in the same transaction;
   - sends the ticket (or the "payment received, no seat yet" email) and the invoice — on a retried delivery only the emails not yet
     sent successfully. A failed email is logged in `email_log` and re-sent from Admin → Bookings (*Resend emails*).
   - Answers **503** while Revolut reports a non-final state (`processing`, `authorised`), so Revolut delivers again.
4. The ticket page polls `get_booking_public` with back-off. It never claims "no money was taken" once a payment page was opened.

Anything that needs a person is written to `payment_alerts`, emailed to `ALERT_EMAIL` (required) and shown on the admin board until
resolved. Refusals return HTTP 200 to Revolut (a retry would not change the outcome); unexpected errors — including failing to store
an alert — return 5xx so Revolut retries.

**Lost webhooks:** Revolut stops retrying after a while. *Admin → Bookings → Check unconfirmed payments* (`reconcile-payments`) asks
Revolut about every unpaid booking of the last 14 days that has an order and runs the same verification path for completed ones.

## Security model

- **Secrets** (Revolut, Resend, service role) exist only as Supabase Edge Function secrets. The browser gets only the public
  Supabase URL + anon key (by design public; it can only call the granted functions).
- **Anonymous users** cannot read any table. They can call `list_departures`, `quote`, `hold_seats`, `get_booking_public`
  (needs the booking's 256-bit token) and `payment_status`. Internal vehicle names are never returned; the plate only after payment.
- **Staff** sign in with Supabase Auth; the `staff` table gives `admin` or `desk`. RLS limits reads; every write goes through a
  function that checks the role (`_require`). Desk cannot change prices, vehicles, settings or see payment alerts.
- **Edge Functions**: CORS allows only the site origin; `staff-actions` checks the caller's role itself and returns generic errors.
- **Invoices** copy issuer and buyer data at issue time and are numbered per year without gaps (`counters` row updated in the
  same transaction). Sales are refused while the issuer data is still the placeholder.
- Public sign-ups are disabled; staff are invited by an admin.

## Testing

| Suite | Command | What it covers |
|---|---|---|
| App unit + component | `cd app && npm run check` | lint (0 warnings), types, Vitest + Testing Library, coverage floors |
| End-to-end | `cd app && npx playwright test` | booking flow in demo mode on mobile + desktop, no horizontal scroll |
| Database | `cd supabase && npm run check` | all SQL functions on PGlite (real Postgres in WASM): pricing vectors, holds/overbooking, RLS, invoices, hardening cases |
| Edge Functions | same | handlers with injected fakes: signature, order verification, duplicates, overbooked, emails; Revolut/Resend clients |
| CI | `.github/workflows/pages.yml` | all of the above + Deno type-check on every push to `main` and every pull request; only a green `main` deploys the site. Database migrations and Edge Functions are deployed by hand (`sb db push`, `sb functions deploy`) after CI is green. |

Not covered automatically (manual go-live smoke test in [RUNBOOK.md](RUNBOOK.md)): the live Revolut sandbox round trip,
real email delivery, and a true concurrent last-seat race against the hosted database.
