// Request handlers with injected dependencies — unit-tested in node, wired to Supabase/Revolut/Resend in each function's index.ts.
//
// Payment safety rules (see docs/ARCHITECTURE.md → "Payment flow"):
//  • a booking is marked paid only after the order is re-read from Revolut and its state, amount and currency match;
//  • a booking has at most one Revolut order (first writer wins, losing orders are cancelled);
//  • anything that needs a human (amount mismatch, duplicate charge, paid-but-overbooked) is recorded as an alert and emailed to the operator.
import { renderAlertEmail, renderConfirmationEmail, renderInvoiceEmail, renderOverbookedEmail, type BookingView, type InvoiceDoc } from './emails.ts';
import type { RevolutOrder, RevolutOrderInput } from './revolut.ts';
import { verifyRevolutSignature } from './revolut.ts';
import { toBase64, type EmailMessage } from './resend.ts';

export interface HeldBooking {
  id: string; token: string; ref: string; amount: number; email?: string; status: string; holdExpiresAt: string | null; routeName: string;
  revolutOrderId?: string | null; checkoutUrl?: string | null;
}
export interface Documents { booking: { id: string; token: string; buyer: { name: string; email?: string } }; view: BookingView; invoice: InvoiceDoc | null; creditNote: InvoiceDoc | null }
export type EmailKind = 'confirmation' | 'invoice' | 'credit_note' | 'update' | 'overbooked' | 'alert';
export interface EmailLog { bookingId: string; kind: EmailKind; to: string; status: 'sent' | 'failed'; providerId?: string; error?: string }
export type AlertKind = 'amount_mismatch' | 'duplicate_payment' | 'overbooked';
export interface PaymentAlert { bookingId: string | null; kind: AlertKind; details: Record<string, unknown> }

export interface Deps {
  db: {
    getHeldBooking(id: string, token: string): Promise<HeldBooking | null>;
    /** Stores the order only if the booking has none yet; returns the order that is stored afterwards (the winner). */
    claimRevolutOrder(id: string, orderId: string, checkoutUrl: string): Promise<{ orderId: string; checkoutUrl: string }>;
    findByRevolutOrder(orderId: string): Promise<string | null>;
    findByRef(ref: string): Promise<string | null>;
    paymentInfo(bookingId: string): Promise<{ amount: number; status: string; revolutOrderId: string | null }>;
    hasSent(bookingId: string, kind: EmailKind): Promise<boolean>;
    markPaid(id: string, method: 'revolut', orderId: string): Promise<{ alreadyPaid: boolean; status: string }>;
    documents(id: string): Promise<Documents>;
    bookingIdsOfDeparture(departureId: string): Promise<string[]>;
    logEmail(e: EmailLog): Promise<void>;
    recordAlert(a: PaymentAlert): Promise<void>;
    /** Bookings with a Revolut order but not (yet) paid — candidates for reconciliation when a webhook was lost. */
    unconfirmedPayments(): Promise<{ bookingId: string; orderId: string }[]>;
    onlinePaymentsEnabled(): Promise<boolean>;
  };
  revolut: {
    createOrder(o: RevolutOrderInput): Promise<{ id: string; checkoutUrl: string }>;
    getOrder(id: string): Promise<RevolutOrder>;
    cancelOrder(id: string): Promise<void>;
  };
  send(m: EmailMessage): Promise<{ id: string }>;
  pdf(inv: InvoiceDoc): Promise<Uint8Array>;
  inviteUser(email: string, role: 'admin' | 'desk', displayName: string): Promise<void>;
  env: { publicBaseUrl: string; mailFrom: string; alertEmail: string; webhookSecret: string; now: () => number; holdMinutes: number };
}

export interface Result { status: number; body?: unknown }
const err = (status: number, code: string, message: string): Result => ({ status, body: { code, message } });

/** Minimum hold time left for starting a payment. */
export const MIN_CHECKOUT_MS = 2 * 60_000;

export const ticketUrl = (base: string, id: string, token: string) => `${base.replace(/\/?$/, '/')}#/booking/${id}?t=${token}`;

export async function handleCreateCheckout(deps: Deps, body: { bookingId?: string; token?: string }): Promise<Result> {
  if (!body?.bookingId || !body?.token) return err(400, 'INVALID', 'Missing booking');
  const b = await deps.db.getHeldBooking(body.bookingId, body.token);
  if (!b) return err(404, 'NOT_FOUND', 'Booking not found');
  if (!(await deps.db.onlinePaymentsEnabled())) {
    return err(409, 'PAYMENTS_OFF', 'Online booking is paused right now — please buy your ticket at the GoOpti desk in arrivals');
  }
  // Refuse when the hold is (nearly) over: a payment finishing after expiry could find the seats resold.
  if (b.status !== 'held' || !b.holdExpiresAt || Date.parse(b.holdExpiresAt) - deps.env.now() < MIN_CHECKOUT_MS) {
    return err(409, 'SALES_CLOSED', 'Your reservation expired — please choose your departure again');
  }
  // Reuse the pending order: a second order would leave the first payment unmatched.
  if (b.revolutOrderId && b.checkoutUrl) return { status: 200, body: { checkoutUrl: b.checkoutUrl } };
  const remainingMin = Math.max(1, Math.floor((Date.parse(b.holdExpiresAt) - deps.env.now()) / 60_000));
  const order = await deps.revolut.createOrder({
    amountMinor: Math.round(Number(b.amount) * 100), currency: 'EUR', description: `GoOpti transfer ${b.routeName} · ${b.ref}`,
    email: b.email, reference: b.ref, redirectUrl: ticketUrl(deps.env.publicBaseUrl, b.id, b.token), expireAfter: `PT${remainingMin}M`,
  });
  const stored = await deps.db.claimRevolutOrder(b.id, order.id, order.checkoutUrl);
  if (stored.orderId !== order.id) {
    // A parallel request stored its order first: void ours so the passenger can only ever pay one.
    await deps.revolut.cancelOrder(order.id).catch((e) => console.error('cancel losing Revolut order failed', order.id, e));
  }
  return { status: 200, body: { checkoutUrl: stored.checkoutUrl } };
}

async function deliver(deps: Deps, bookingId: string, kind: EmailLog['kind'], to: string, m: Omit<EmailMessage, 'from' | 'to'>) {
  try {
    const r = await deps.send({ ...m, from: deps.env.mailFrom, to });
    await deps.db.logEmail({ bookingId, kind, to, status: 'sent', providerId: r.id });
  } catch (e) {
    await deps.db.logEmail({ bookingId, kind, to, status: 'failed', error: e instanceof Error ? e.message : String(e) });
  }
}

async function deliverInvoice(deps: Deps, bookingId: string, to: string, inv: InvoiceDoc) {
  const kind = inv.kind === 'credit_note' ? 'credit_note' : 'invoice';
  try {
    const r = renderInvoiceEmail(inv);
    const pdf = await deps.pdf(inv);
    await deliver(deps, bookingId, kind, to, { ...r, attachments: [{ filename: `${kind === 'credit_note' ? 'credit-note' : 'invoice'}-${inv.number}.pdf`, content: toBase64(pdf) }] });
  } catch (e) {
    await deps.db.logEmail({ bookingId, kind, to, status: 'failed', error: e instanceof Error ? e.message : String(e) });
  }
}

/**
 * Ticket (or apology for an overbooked payment) + invoice.
 * `onlyMissing` skips emails already sent successfully — used by webhook retries so nothing goes out twice.
 */
export async function sendBookingEmails(deps: Deps, bookingId: string, o: { updated?: boolean; ticketOnly?: boolean; onlyMissing?: boolean } = {}): Promise<void> {
  const docs = await deps.db.documents(bookingId);
  const to = docs.booking.buyer.email;
  if (!to) return;
  const link = ticketUrl(deps.env.publicBaseUrl, docs.booking.id, docs.booking.token);
  const overbooked = docs.view.status === 'paid_overbooked';
  const firstKind: EmailKind = o.updated ? 'update' : overbooked ? 'overbooked' : 'confirmation';
  if (!o.onlyMissing || !(await deps.db.hasSent(bookingId, firstKind))) {
    const first = overbooked && !o.updated
      ? renderOverbookedEmail(docs.view, { ticketUrl: link })
      : renderConfirmationEmail(docs.view, { baseUrl: deps.env.publicBaseUrl, ticketUrl: link, updated: o.updated });
    await deliver(deps, bookingId, firstKind, to, first);
  }
  if (!o.ticketOnly && docs.invoice && (!o.onlyMissing || !(await deps.db.hasSent(bookingId, 'invoice')))) {
    await deliverInvoice(deps, bookingId, to, docs.invoice);
  }
}

/**
 * Records a payment problem for staff and emails the operator.
 * Throws if the alert cannot be stored: the caller then answers 5xx so Revolut retries — a payment problem must never vanish.
 * (The email is best effort: `deliver` logs its own failures.)
 */
async function raiseAlert(deps: Deps, alert: PaymentAlert): Promise<void> {
  console.warn('payment alert', JSON.stringify(alert));
  await deps.db.recordAlert(alert);
  await deliver(deps, alert.bookingId ?? '', 'alert', deps.env.alertEmail, renderAlertEmail(alert));
}

export async function sendCreditNote(deps: Deps, bookingId: string): Promise<void> {
  const docs = await deps.db.documents(bookingId);
  if (docs.booking.buyer.email && docs.creditNote) {
    await deliverInvoice(deps, bookingId, docs.booking.buyer.email, docs.creditNote);
  }
}

export async function handleWebhook(deps: Deps, rawBody: string, headers: Record<string, string | null | undefined>): Promise<Result> {
  const ok = await verifyRevolutSignature(rawBody, headers['revolut-request-timestamp'] ?? '', headers['revolut-signature'] ?? '', deps.env.webhookSecret, deps.env.now());
  if (!ok) return err(401, 'FORBIDDEN', 'Invalid signature');
  let evt: { event?: string; order_id?: string; merchant_order_ext_ref?: string };
  try { evt = JSON.parse(rawBody); } catch { return err(400, 'INVALID', 'Invalid JSON'); }
  if (evt.event !== 'ORDER_COMPLETED' || !evt.order_id) return { status: 204 };
  const bookingId = (await deps.db.findByRevolutOrder(evt.order_id))
    ?? (evt.merchant_order_ext_ref ? await deps.db.findByRef(evt.merchant_order_ext_ref) : null);
  if (!bookingId) {
    console.warn('webhook: no booking for this order (other integration on the merchant account?)', { orderId: evt.order_id, ref: evt.merchant_order_ext_ref });
    return { status: 204 };
  }
  return (await confirmOrder(deps, bookingId, evt.order_id)).result;
}

/** Revolut order states after which nothing will change any more. */
const FINAL_STATES = ['COMPLETED', 'CANCELLED', 'FAILED'];

/**
 * The one path that marks a booking paid (webhook and reconciliation): re-read the order from Revolut, compare it with the
 * booking, then mark paid and send what is missing. Refusals that need a person raise an alert and answer 200 (no retry);
 * a not-yet-final order answers 503 so Revolut retries later.
 */
async function confirmOrder(deps: Deps, bookingId: string, orderId: string): Promise<{ result: Result; confirmed: boolean }> {
  const done = (result: Result, confirmed = false) => ({ result, confirmed });
  const [order, info] = await Promise.all([deps.revolut.getOrder(orderId), deps.db.paymentInfo(bookingId)]);
  const state = order.state.toUpperCase();
  if (state !== 'COMPLETED') {
    return FINAL_STATES.includes(state)
      ? done({ status: 200, body: { ignored: `order ${order.state}` } })
      : done({ status: 503, body: { retry: `order ${order.state}` } });
  }
  const expectedMinor = Math.round(info.amount * 100);
  if (order.currency !== 'EUR' || order.amountMinor !== expectedMinor) {
    await raiseAlert(deps, { bookingId, kind: 'amount_mismatch',
      details: { orderId: order.id, paidMinor: order.amountMinor, currency: order.currency, expectedMinor } });
    return done({ status: 200, body: { ignored: 'amount mismatch' } });
  }
  const alreadyPaid = info.status === 'paid' || info.status === 'paid_overbooked';
  if (alreadyPaid && info.revolutOrderId && info.revolutOrderId !== order.id) {
    await raiseAlert(deps, { bookingId, kind: 'duplicate_payment', details: { orderId: order.id, paidOrderId: info.revolutOrderId, amountMinor: order.amountMinor } });
    return done({ status: 200, body: { ignored: 'duplicate payment' } });
  }

  const r = await deps.db.markPaid(bookingId, 'revolut', order.id);
  if (!r.alreadyPaid && r.status === 'paid_overbooked') {
    await raiseAlert(deps, { bookingId, kind: 'overbooked', details: { orderId: order.id, amountMinor: order.amountMinor } });
  }
  await sendBookingEmails(deps, bookingId, { onlyMissing: true });
  return done({ status: 204 }, !r.alreadyPaid);
}

/** Safety net for lost webhooks: re-checks every unpaid booking that has a Revolut order. Admin action (also safe to run on a schedule). */
export async function reconcilePayments(deps: Deps): Promise<{ checked: number; confirmed: number }> {
  const list = await deps.db.unconfirmedPayments();
  let confirmed = 0;
  for (const { bookingId, orderId } of list) {
    try {
      if ((await confirmOrder(deps, bookingId, orderId)).confirmed) confirmed++;
    } catch (e) {
      console.error('reconcile failed for booking', bookingId, e);
    }
  }
  return { checked: list.length, confirmed };
}

export type StaffActionBody =
  | { action: 'send-booking-emails' | 'send-credit-note' | 'send-update'; bookingId: string }
  | { action: 'notify-vehicle-change'; departureId: string }
  | { action: 'invite'; email: string; role: 'admin' | 'desk'; displayName: string }
  | { action: 'reconcile-payments' };

export async function handleStaffAction(deps: Deps, role: 'admin' | 'desk' | null, body: StaffActionBody): Promise<Result> {
  try {
    return await runStaffAction(deps, role, body);
  } catch (e) {
    console.error('staff action failed', body?.action, e);
    return err(500, 'INVALID', 'The action failed — please try again');
  }
}

async function runStaffAction(deps: Deps, role: 'admin' | 'desk' | null, body: StaffActionBody): Promise<Result> {
  if (!role) return err(403, 'FORBIDDEN', 'Not allowed');
  const adminOnly = ['invite', 'send-credit-note', 'send-update', 'notify-vehicle-change', 'reconcile-payments'];
  if (adminOnly.includes(body.action) && role !== 'admin') return err(403, 'FORBIDDEN', 'Not allowed');
  switch (body.action) {
    case 'send-booking-emails': await sendBookingEmails(deps, body.bookingId); break;
    case 'send-update': await sendBookingEmails(deps, body.bookingId, { updated: true, ticketOnly: true }); break;
    case 'send-credit-note': await sendCreditNote(deps, body.bookingId); break;
    case 'notify-vehicle-change':
      for (const id of await deps.db.bookingIdsOfDeparture(body.departureId)) await sendBookingEmails(deps, id, { updated: true, ticketOnly: true });
      break;
    case 'reconcile-payments':
      return { status: 200, body: await reconcilePayments(deps) };
    case 'invite':
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email) || !['admin', 'desk'].includes(body.role)) return err(400, 'INVALID', 'Email or role is invalid');
      await deps.inviteUser(body.email, body.role, body.displayName);
      break;
    default: return err(400, 'INVALID', 'Unknown action');
  }
  return { status: 200, body: { ok: true } };
}
