# Production hardening plan (2026-12-03)

Source: independent security/correctness audit of the whole repo before go-live with real card payments.
Every fix lands test-first (failing test → fix → full suite green). Migrations 0001–0004 have never been deployed,
so they are edited in place to keep one clean baseline; after the first deploy every change is a new migration.

## Payment integrity
| # | Finding | Fix | Test |
|---|---------|-----|------|
| P1 | Webhook trusts the event; never checks state/amount/currency | Webhook fetches `GET /api/orders/{id}` and requires `state=completed`, `currency=EUR`, `amount = booking amount` before `mark_paid`; mismatch → logged + 200 (no retry storm), booking stays unpaid | handlers: amount/currency/state mismatch refused |
| P2 | Two concurrent checkouts → two payable orders (double charge) | `claim_revolut_order` stores the order only if none is stored (conditional update); loser order is cancelled at Revolut and the stored URL is returned | handlers + SQL: second claim returns first order |
| P3 | Second payment on an already-paid booking is silently kept | Webhook compares `order_id` with the stored one; a different completed order on a paid booking is recorded as `duplicate_payment` in `payment_alerts` and emailed to the operator | handlers: duplicate flagged |
| P4 | Missing `REVOLUT_WEBHOOK_SECRET` silently rejects every payment | Secret is required at start-up (throws → 500, visible in logs); `REVOLUT_ENV` must be exactly `sandbox` or `production` | deps env parsing |
| P5 | Checkout started with seconds left on the hold | Refuse checkout with < 2 minutes of hold left | handlers |
| P6 | Paid-then-cancelled booking + webhook retry → 500 loop | `_mark_paid` returns `alreadyPaid` when an invoice already exists | SQL |

## Passenger outcome
| # | Finding | Fix |
|---|---------|-----|
| O1 | `paid_overbooked` gets a normal "you're booked" ticket | Ticket page + email say "payment received, we'll rebook or refund you — we'll contact you"; operator alerted |
| O2 | Late webhook → page says "no money was taken" | Public view exposes `paymentStarted`; page shows "verifying your payment" instead, polling continues with back-off (no 2-minute stop) |
| O3 | Credit note says "will be refunded" but nothing refunds | Kept: refunds are made by hand in Revolut Business; the cancel dialog tells the admin to do it and the RUNBOOK covers it. Automatic refunds deferred (see below) |

## Data validity and invoices
- Placeholder issuer data (`SI00000000`) → `_create_hold` refuses every sale (web and desk) until the real company data is saved
  (not in `_issue`: that would make an already-paid webhook fail).
- Buyer input bounded (name/email/phone ≤ 120, company = {name, address, vatId} strings ≤ 200) in SQL and the demo API.
- `save_departure`: tiers must be an array of {seatCount ≥ 1 int, pricePerSeat number in limits}.
- `repeat_departure`: weekdays required (non-empty, 1–7); same route+time is not duplicated.
- Settings validated by a trigger (hold minutes 5–60, VAT 0–0.3, prices in limits, discounts 0–50 %).
- `move_booking`: target must be scheduled, in the future, same route; own seats are not counted against it.
- Demo mode keeps the placeholder company data (the no-sales rule applies only to the live database).
- Lock order unified (departure before booking) in `_mark_paid` to avoid deadlocks with `save_departure`.
- Indexes on `bookings.revolut_order_id`, `email_log.booking_id`.

## Operations and security
- On a retried webhook delivery only emails not yet sent successfully go out (per-kind check). A failed email after a successful
  delivery is not retried automatically — it is in `email_log` and re-sent from Admin → Bookings.
- CORS restricted to the site origin (`PUBLIC_BASE_URL`); staff-actions returns generic errors, details only in logs.
- Supabase public sign-ups disabled (`config.toml`); staff are invited only.
- Demo API parity: 60-passenger cap, buyer bounds, move checks.

## Not fixed in code — go-live blockers for the client (documented in RUNBOOK)
- **FURS fiscal verification** of desk cash/card invoices (and possibly online card) — client deferred; must be decided with the accountant before desk sales go live.
- **Bulk seat-hogging** with throwaway emails: needs a bot check (Cloudflare Turnstile) in front of `hold_seats` — needs a site key from the client.
- **Automatic refunds** via Revolut API — manual for now by decision above.

## Decisions made during implementation
- Migrations 0001–0004 edited in place (never deployed); from the first `db push` on, only new migrations.
- Webhook refusals (amount mismatch, duplicate, not completed) answer HTTP 200 so Revolut does not retry; errors answer 5xx.
- Missing webhook secret fails every Edge Function at start-up, including checkout — no sale can start that could not be confirmed.
- Payment alerts in the demo API are always empty (they only come from the live webhook).

## Final review fixes (independent reviewer, 2026-12-03)
- Settings trigger requires JSON numbers (whole numbers where cast to int) and route prices — an empty VAT field would otherwise break every invoice.
- Storing an alert that fails → 5xx (retry); non-final order state → 503 (retry); `ALERT_EMAIL` required; unknown bookings logged.
- `reconcile-payments` admin action + `unconfirmed_payments()` recover payments whose webhooks were lost.
- `mark_paid` re-locks if the booking moved between reading and locking; buyer company reduced to name/address/vatId.
- Ticket page: cancelled-while-paying shows "verifying"; after the wait limit it says so instead of spinning.
- Demo API: settings validation, weekday + duplicate check on repeat, 2-minute checkout rule.
- CI: runs on `main` are not cancelled mid-deploy; docs corrected (lock order, CI scope, email retries).
