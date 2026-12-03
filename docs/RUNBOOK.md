# Runbook — operating the LJU shuttle app

For the operator (GoOpti / Markun) and whoever maintains the app.

## Go-live blockers (decide before taking real money)

| Topic | Why it matters | Owner |
|---|---|---|
| **FURS fiscal verification** (ZDavPR) | Desk sales paid in cash or by card terminal very likely need a fiscally verified invoice (ZOI/EOR, premises/device numbering). The app does **not** fiscalize yet (deferred by the client). Until decided with the accountant: don't sell at the desk through the app, or use the existing certified cash register for desk sales. Ask the accountant whether online card sales need it too. | Client + accountant |
| **Company data** | Invoices copy the issuer data. The app refuses all sales until Admin → Prices & settings has the real address and VAT ID. | Admin |
| **Bot protection** | A script with throwaway emails can hold many seats for 15 minutes at a time. If that happens, add Cloudflare Turnstile in front of `hold_seats` (needs a site key) — meanwhile switch **Online payments** off. | Maintainer |
| **Refunds** | Refunds are done by hand in Revolut Business (the app issues the credit note and tells the passenger). | Admin |

## Go-live smoke test

Run in sandbox (`REVOLUT_ENV=sandbox`), then once more in production with a small real payment refunded afterwards.

1. Online booking with a Revolut test card → redirected back, ticket shows plate; ticket email + invoice email (PDF) arrive.
2. Click *Pay* twice quickly (or retry after a network error) → the same Revolut order is reused; only one payment is possible.
3. Desk sale (cash) → printed ticket; invoice email if an email was given.
4. Admin cancels a paid booking → credit note email; refund it in Revolut Business.
5. Switch **Online payments** off → landing shows "Online booking is paused"; desk still sells. Switch it back on.
6. Change the van of a departure with bookings → passengers get an "Updated" ticket.
7. Two people book the last seat at the same moment → exactly one succeeds.
8. Revolut dashboard → Webhooks shows deliveries with HTTP 204.
9. Admin → Bookings → *Check unconfirmed payments* → "Checked 0 …" (nothing pending).

## Everyday operations

- **Block seats sold elsewhere** (e.g. in the GoOpti system): Admin → Departures → edit → *Blocked seats*.
- **Pause online sales** (incident, payment trouble, event): Admin → Prices & settings → *Online payments* off → Save.
- **Settlement with Markun**: Admin → Bookings → filter by dates → *Export CSV* (gross / VAT / net per booking).
- **Staff**: Admin → Staff → invite by email (admin or desk). Remove access by deactivating the staff row (Supabase dashboard).

## Payment alerts (red banner on Admin → Today, also emailed to `ALERT_EMAIL`)

| Alert | Meaning | What to do |
|---|---|---|
| *Paid but no seat* (`overbooked`) | Payment arrived after the seats were gone (hold expired and resold, or departure/booking cancelled). The passenger was told not to go to the van. | Call/email the passenger. Bookings → **Move** to the next departure with seats (they get an updated ticket), or **Cancel** (credit note) and refund in Revolut. Then *Mark resolved*. |
| *Booking paid twice* (`duplicate_payment`) | A second Revolut order for the same booking was completed. The booking keeps the first payment. | Revolut Business → refund the order id shown in the alert. *Mark resolved*. |
| *Amount does not match* (`amount_mismatch`) | Revolut reports a different amount/currency than the booking. The booking was **not** marked paid. | Check the order in Revolut. If genuine: refund it and ask the passenger to book again. If it is a bug, contact the maintainer before resolving. |

## Incidents

| Symptom | Check | Fix |
|---|---|---|
| Passengers pay but get no ticket | Supabase → Edge Functions → `revolut-webhook` logs; Revolut → Webhooks deliveries | 401 = wrong `REVOLUT_WEBHOOK_SECRET` (set the secret of the registered webhook). 500 = see log. After fixing, click **Admin → Bookings → Check unconfirmed payments**: it asks Revolut about every unpaid booking with an order and confirms the paid ones (Revolut's own retries stop after a while). |
| "Payment provider is not reachable" at checkout | `create-checkout` logs | Revolut outage or wrong `REVOLUT_SECRET_KEY` / `REVOLUT_ENV`. Pause online payments meanwhile. |
| Emails not arriving | `email_log` table (status `failed`, error text), Resend dashboard | Domain verification / API key. Re-send from Admin → Bookings → *Resend emails*. |
| A key may have leaked | — | Revolut Business → API → regenerate the secret key → `sb secrets set REVOLUT_SECRET_KEY=...` (same for the webhook secret / Resend key). No redeploy of the site needed. |
| Holds never expire | Supabase → Database → Cron jobs (`expire_holds`, every minute) | Re-enable pg_cron / run migration 0004. Expired holds are also ignored on read, so seats are not lost meanwhile. |

## Backups and data

Supabase takes daily backups (Pro plan: point-in-time recovery). Invoices and credit notes must be kept for 10 years (Slovenian
tax law) — export the `invoices` table yearly (Supabase → Table editor → Export CSV) and archive it with the accountant.

## Deploying changes

Push to `main` → GitHub Actions runs all tests → deploys the site. Database/function changes are deployed by hand:
`sb db push` (new migration files only — never edit an applied migration) and `sb functions deploy <name>`.
