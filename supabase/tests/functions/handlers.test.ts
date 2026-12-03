import { createHmac } from 'node:crypto';
import { vi } from 'vitest';
import { handleCreateCheckout, handleStaffAction, handleWebhook, type Deps, type Documents } from '../../functions/_shared/handlers';

const view: Documents['view'] = { ref: 'LJU-AAA111', status: 'paid', routeCode: 'LJU-LJ', routeName: 'Ljubljana Airport → Ljubljana', destinationLabel: 'x', departsAt: '2026-11-25T13:30:00Z',
  product: 'shared', passengers: 1, amount: 12, lines: [], plate: 'LJ-AB-123', meetingPoint: { imageUrl: 'a.svg', text: 't' }, supportPhone: '1', buyerName: 'Ana', holdExpiresAt: null };
const company = { name: 'Markun Borut d.o.o.', address: 'a', vatId: 'v', regNo: 'r', iban: 'i', email: 'e', phone: 'p' };
const invoice: NonNullable<Documents['invoice']> = { kind: 'invoice', number: '2026-000001', issuedAt: '2026-11-25T12:00:00Z', serviceDate: '2026-11-25', company, buyer: { name: 'Ana', email: 'ana@example.com' },
  lines: [{ description: 'd', qty: 1, unitGross: 12, gross: 12 }], vatRate: 0.095, net: 10.96, vat: 1.04, gross: 12, paymentMethod: 'revolut', refersTo: null };

type TestDeps = Deps & { sent: { to: string; subject: string; text?: string; attachments?: unknown[] }[] };

/** Happy-path dependencies: a held 12 € booking b1 whose Revolut order ord_1 completed for exactly 12 €. */
function deps(over: Partial<Deps['db']> = {}, revolut: Partial<Deps['revolut']> = {}): TestDeps {
  const sent: TestDeps['sent'] = [];
  return {
    sent,
    db: {
      getHeldBooking: vi.fn(async () => ({ id: 'b1', token: 'tok', ref: 'LJU-AAA111', amount: 12, email: 'ana@example.com', status: 'held', holdExpiresAt: '2026-11-25T12:10:00Z', routeName: 'LJU → LJ' })),
      claimRevolutOrder: vi.fn(async (_id: string, orderId: string, checkoutUrl: string) => ({ orderId, checkoutUrl })),
      findByRevolutOrder: vi.fn(async () => 'b1'),
      findByRef: vi.fn(async () => null),
      paymentInfo: vi.fn(async () => ({ amount: 12, status: 'held', revolutOrderId: 'ord_1' })),
      hasSent: vi.fn(async () => false),
      markPaid: vi.fn(async () => ({ alreadyPaid: false, status: 'paid' })),
      documents: vi.fn(async () => ({ booking: { id: 'b1', token: 'tok', buyer: { name: 'Ana', email: 'ana@example.com' } }, view, invoice, creditNote: null })),
      bookingIdsOfDeparture: vi.fn(async () => ['b1']),
      logEmail: vi.fn(async () => {}),
      recordAlert: vi.fn(async () => {}),
      unconfirmedPayments: vi.fn(async () => []),
      onlinePaymentsEnabled: vi.fn(async () => true),
      ...over,
    },
    revolut: {
      createOrder: vi.fn(async () => ({ id: 'ord_1', checkoutUrl: 'https://checkout.revolut.com/payment-link/x' })),
      getOrder: vi.fn(async (id: string) => ({ id, state: 'COMPLETED', amountMinor: 1200, currency: 'EUR' })),
      cancelOrder: vi.fn(async () => {}),
      ...revolut,
    },
    send: vi.fn(async (m) => { sent.push(m); return { id: 'em_1' }; }),
    pdf: vi.fn(async () => new Uint8Array([37, 80, 68, 70])),
    inviteUser: vi.fn(async () => {}),
    env: { publicBaseUrl: 'https://site.test/app/', mailFrom: 'GoOpti <tickets@x.test>', alertEmail: 'ops@x.test', webhookSecret: 'wsk_1',
      now: () => Date.parse('2026-11-25T12:00:00Z'), holdMinutes: 15 },
  };
}

test('create-checkout charges the DB amount and stores the Revolut order id', async () => {
  const d = deps();
  const r = await handleCreateCheckout(d, { bookingId: 'b1', token: 'tok' });
  expect(r).toEqual({ status: 200, body: { checkoutUrl: 'https://checkout.revolut.com/payment-link/x' } });
  expect(d.revolut.createOrder).toHaveBeenCalledWith(expect.objectContaining({ amountMinor: 1200, currency: 'EUR', reference: 'LJU-AAA111', email: 'ana@example.com',
    redirectUrl: 'https://site.test/app/#/booking/b1?t=tok' }));
  expect(d.db.claimRevolutOrder).toHaveBeenCalledWith('b1', 'ord_1', 'https://checkout.revolut.com/payment-link/x');
});

test('create-checkout refuses unknown or expired holds', async () => {
  const d = deps({ getHeldBooking: vi.fn(async () => null) });
  expect((await handleCreateCheckout(d, { bookingId: 'b1', token: 'x' })).status).toBe(404);
  const e = deps({ getHeldBooking: vi.fn(async () => ({ id: 'b1', token: 'tok', ref: 'r', amount: 12, status: 'held', holdExpiresAt: '2000-01-01T00:00:00Z', routeName: 'x' })) });
  expect(await handleCreateCheckout(e, { bookingId: 'b1', token: 'tok' })).toMatchObject({ status: 409, body: { code: 'SALES_CLOSED' } });
});

const signed = (body: string, ts = String(Date.parse('2026-11-25T12:00:00Z'))) => ({
  'revolut-request-timestamp': ts, 'revolut-signature': 'v1=' + createHmac('sha256', 'wsk_1').update(`v1.${ts}.${body}`).digest('hex') });

test('webhook rejects bad signatures', async () => {
  const d = deps();
  const r = await handleWebhook(d, '{"event":"ORDER_COMPLETED","order_id":"ord_1"}', { 'revolut-request-timestamp': '1', 'revolut-signature': 'v1=00' });
  expect(r.status).toBe(401);
  expect(d.db.markPaid).not.toHaveBeenCalled();
});

test('ORDER_COMPLETED marks paid and sends ticket then invoice with PDF', async () => {
  const d = deps();
  const body = '{"event":"ORDER_COMPLETED","order_id":"ord_1","merchant_order_ext_ref":"LJU-AAA111"}';
  expect((await handleWebhook(d, body, signed(body))).status).toBe(204);
  expect(d.db.markPaid).toHaveBeenCalledWith('b1', 'revolut', 'ord_1');
  expect(d.sent.map((m) => m.subject)).toEqual([expect.stringContaining('Your GoOpti transfer'), 'Invoice 2026-000001 · Markun Borut d.o.o.']);
  expect(d.sent[1].attachments).toHaveLength(1);
  expect(d.db.logEmail).toHaveBeenCalledTimes(2);
});

test('a repeated webhook does not send emails twice; other events are acknowledged', async () => {
  const d = deps({ markPaid: vi.fn(async () => ({ alreadyPaid: true, status: 'paid' })), hasSent: vi.fn(async () => true) });
  const body = '{"event":"ORDER_COMPLETED","order_id":"ord_1"}';
  expect((await handleWebhook(d, body, signed(body))).status).toBe(204);
  expect(d.sent).toHaveLength(0);
  const other = '{"event":"ORDER_PAYMENT_DECLINED","order_id":"ord_1"}';
  expect((await handleWebhook(d, other, signed(other))).status).toBe(204);
});

test('a failing email is logged but the webhook still succeeds', async () => {
  const d = deps();
  d.send = vi.fn(async () => { throw new Error('smtp down'); });
  const body = '{"event":"ORDER_COMPLETED","order_id":"ord_1"}';
  expect((await handleWebhook(d, body, signed(body))).status).toBe(204);
  expect(d.db.logEmail).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed', error: 'smtp down' }));
});

test('staff actions need the right role', async () => {
  const d = deps();
  expect((await handleStaffAction(d, null, { action: 'send-booking-emails', bookingId: 'b1' })).status).toBe(403);
  expect((await handleStaffAction(d, 'desk', { action: 'invite', email: 'x@y.z', role: 'desk', displayName: 'X' })).status).toBe(403);
  expect((await handleStaffAction(d, 'desk', { action: 'send-booking-emails', bookingId: 'b1' })).status).toBe(200);
  expect((await handleStaffAction(d, 'admin', { action: 'invite', email: 'x@y.z', role: 'desk', displayName: 'X' })).status).toBe(200);
  expect(d.inviteUser).toHaveBeenCalledWith('x@y.z', 'desk', 'X');
});

test('vehicle change re-sends updated tickets to every paid passenger', async () => {
  const d = deps({ bookingIdsOfDeparture: vi.fn(async () => ['b1', 'b2']) });
  await handleStaffAction(d, 'admin', { action: 'notify-vehicle-change', departureId: 'dep1' });
  expect(d.sent).toHaveLength(2);
  expect(d.sent[0].subject).toMatch(/^Updated: /);
});

test('a second checkout call reuses the existing Revolut order instead of creating a new one', async () => {
  const d = deps({ getHeldBooking: vi.fn(async () => ({ id: 'b1', token: 'tok', ref: 'r', amount: 12, status: 'held', holdExpiresAt: '2026-11-25T12:10:00Z',
    routeName: 'x', revolutOrderId: 'ord_0', checkoutUrl: 'https://checkout.revolut.com/payment-link/old' })) });
  const r = await handleCreateCheckout(d, { bookingId: 'b1', token: 'tok' });
  expect(r.body).toEqual({ checkoutUrl: 'https://checkout.revolut.com/payment-link/old' });
  expect(d.revolut.createOrder).not.toHaveBeenCalled();
});

test('webhook falls back to the booking ref when the order id is unknown', async () => {
  const d = deps({ findByRevolutOrder: vi.fn(async () => null), findByRef: vi.fn(async () => 'b1') });
  const body = '{"event":"ORDER_COMPLETED","order_id":"ord_x","merchant_order_ext_ref":"LJU-AAA111"}';
  await handleWebhook(d, body, signed(body));
  expect(d.db.findByRef).toHaveBeenCalledWith('LJU-AAA111');
  expect(d.db.markPaid).toHaveBeenCalledWith('b1', 'revolut', 'ord_x');
});

test('a retried webhook sends the emails if the first attempt never did', async () => {
  const d = deps({ markPaid: vi.fn(async () => ({ alreadyPaid: true, status: 'paid' })), hasSent: vi.fn(async () => false) });
  const body = '{"event":"ORDER_COMPLETED","order_id":"ord_1"}';
  await handleWebhook(d, body, signed(body));
  expect(d.sent).toHaveLength(2);
});

test('a broken invoice PDF still lets the ticket email go out', async () => {
  const d = deps();
  d.pdf = vi.fn(async () => { throw new Error('pdf boom'); });
  const body = '{"event":"ORDER_COMPLETED","order_id":"ord_1"}';
  expect((await handleWebhook(d, body, signed(body))).status).toBe(204);
  expect(d.sent).toHaveLength(1);
  expect(d.db.logEmail).toHaveBeenCalledWith(expect.objectContaining({ kind: 'invoice', status: 'failed', error: 'pdf boom' }));
});

test('create-checkout refuses when online payments are switched off', async () => {
  const d = deps({ onlinePaymentsEnabled: vi.fn(async () => false) });
  expect(await handleCreateCheckout(d, { bookingId: 'b1', token: 'tok' })).toMatchObject({ status: 409, body: { code: 'PAYMENTS_OFF' } });
  expect(d.revolut.createOrder).not.toHaveBeenCalled();
});

// ---------------------------------------------------------------- hardening (docs/hardening-plan.md)

const completed = '{"event":"ORDER_COMPLETED","order_id":"ord_1","merchant_order_ext_ref":"LJU-AAA111"}';

test('webhook verifies the order at Revolut and refuses a different amount', async () => {
  const d = deps({}, { getOrder: vi.fn(async (id: string) => ({ id, state: 'COMPLETED', amountMinor: 100, currency: 'EUR' })) });
  expect((await handleWebhook(d, completed, signed(completed))).status).toBe(200);
  expect(d.revolut.getOrder).toHaveBeenCalledWith('ord_1');
  expect(d.db.markPaid).not.toHaveBeenCalled();
  expect(d.db.recordAlert).toHaveBeenCalledWith(expect.objectContaining({ bookingId: 'b1', kind: 'amount_mismatch' }));
  expect(d.sent.map((m) => m.to)).toEqual(['ops@x.test']);
});

test('webhook refuses a wrong currency or an order that is not completed', async () => {
  const gbp = deps({}, { getOrder: vi.fn(async (id: string) => ({ id, state: 'COMPLETED', amountMinor: 1200, currency: 'GBP' })) });
  await handleWebhook(gbp, completed, signed(completed));
  expect(gbp.db.markPaid).not.toHaveBeenCalled();
  const pending = deps({}, { getOrder: vi.fn(async (id: string) => ({ id, state: 'pending', amountMinor: 1200, currency: 'EUR' })) });
  expect((await handleWebhook(pending, completed, signed(completed))).status).toBe(503); // not final yet → Revolut retries
  expect(pending.db.markPaid).not.toHaveBeenCalled();
});

test('a second completed order on an already-paid booking is flagged as a duplicate charge', async () => {
  const d = deps({ paymentInfo: vi.fn(async () => ({ amount: 12, status: 'paid', revolutOrderId: 'ord_0' })) });
  expect((await handleWebhook(d, completed, signed(completed))).status).toBe(200);
  expect(d.db.markPaid).not.toHaveBeenCalled();
  expect(d.db.recordAlert).toHaveBeenCalledWith(expect.objectContaining({ kind: 'duplicate_payment', details: expect.objectContaining({ orderId: 'ord_1', paidOrderId: 'ord_0' }) }));
  expect(d.sent[0].to).toBe('ops@x.test');
});

test('an overbooked late payment gets an apology email, not a ticket, and alerts the operator', async () => {
  const d = deps({ markPaid: vi.fn(async () => ({ alreadyPaid: false, status: 'paid_overbooked' })),
    documents: vi.fn(async () => ({ booking: { id: 'b1', token: 'tok', buyer: { name: 'Ana', email: 'ana@example.com' } }, view: { ...view, status: 'paid_overbooked' }, invoice, creditNote: null })) });
  await handleWebhook(d, completed, signed(completed));
  const toPassenger = d.sent.filter((m) => m.to === 'ana@example.com').map((m) => m.subject);
  expect(toPassenger[0]).toMatch(/payment received/i);
  expect(toPassenger.some((s) => /Your GoOpti transfer/.test(s))).toBe(false);
  expect(d.db.recordAlert).toHaveBeenCalledWith(expect.objectContaining({ kind: 'overbooked' }));
  expect(d.sent.some((m) => m.to === 'ops@x.test')).toBe(true);
});

test('a retried webhook re-sends only the email that failed before', async () => {
  const d = deps({ markPaid: vi.fn(async () => ({ alreadyPaid: true, status: 'paid' })), hasSent: vi.fn(async (_b: string, kind: string) => kind === 'confirmation') });
  await handleWebhook(d, completed, signed(completed));
  expect(d.sent.map((m) => m.subject)).toEqual(['Invoice 2026-000001 · Markun Borut d.o.o.']);
});

test('concurrent checkouts: the losing Revolut order is cancelled and the stored one is returned', async () => {
  const d = deps({ claimRevolutOrder: vi.fn(async () => ({ orderId: 'ord_0', checkoutUrl: 'https://checkout.revolut.com/payment-link/first' })) });
  const r = await handleCreateCheckout(d, { bookingId: 'b1', token: 'tok' });
  expect(r.body).toEqual({ checkoutUrl: 'https://checkout.revolut.com/payment-link/first' });
  expect(d.revolut.cancelOrder).toHaveBeenCalledWith('ord_1');
});

test('checkout is refused when less than 2 minutes of the hold are left', async () => {
  const d = deps({ getHeldBooking: vi.fn(async () => ({ id: 'b1', token: 'tok', ref: 'r', amount: 12, status: 'held', holdExpiresAt: '2026-11-25T12:01:30Z', routeName: 'x' })) });
  expect(await handleCreateCheckout(d, { bookingId: 'b1', token: 'tok' })).toMatchObject({ status: 409, body: { code: 'SALES_CLOSED' } });
  expect(d.revolut.createOrder).not.toHaveBeenCalled();
});

test('staff action errors are generic; details stay in the server log', async () => {
  const d = deps({ documents: vi.fn(async () => { throw new Error('relation "x" does not exist at db.internal:5432'); }) });
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  const r = await handleStaffAction(d, 'admin', { action: 'send-booking-emails', bookingId: 'b1' });
  expect(r).toEqual({ status: 500, body: { code: 'INVALID', message: 'The action failed — please try again' } });
  expect(spy).toHaveBeenCalled();
  spy.mockRestore();
});

// ---------------------------------------------------------------- final-review fixes

test('if the alert cannot be recorded, the webhook fails (5xx) so Revolut retries instead of the payment being forgotten', async () => {
  const d = deps({ recordAlert: vi.fn(async () => { throw new Error('db down'); }) },
    { getOrder: vi.fn(async (id: string) => ({ id, state: 'COMPLETED', amountMinor: 100, currency: 'EUR' })) });
  await expect(handleWebhook(d, completed, signed(completed))).rejects.toThrow('db down');
});

test('an order that Revolut does not yet report as completed is retried later (503), not dropped', async () => {
  const d = deps({}, { getOrder: vi.fn(async (id: string) => ({ id, state: 'processing', amountMinor: 1200, currency: 'EUR' })) });
  expect((await handleWebhook(d, completed, signed(completed))).status).toBe(503);
  expect(d.db.markPaid).not.toHaveBeenCalled();
});

test('a completed order for an unknown booking is logged', async () => {
  const d = deps({ findByRevolutOrder: vi.fn(async () => null), findByRef: vi.fn(async () => null) });
  const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect((await handleWebhook(d, completed, signed(completed))).status).toBe(204);
  expect(spy).toHaveBeenCalledWith(expect.stringContaining('no booking'), expect.anything());
  spy.mockRestore();
});

test('reconcile: completed orders whose webhook never arrived are verified and marked paid; others are left alone', async () => {
  const getOrder = vi.fn(async (id: string) => ({ id, state: id === 'ord_paid' ? 'completed' : 'pending', amountMinor: 1200, currency: 'EUR' }));
  const d = deps({ unconfirmedPayments: vi.fn(async () => [{ bookingId: 'b1', orderId: 'ord_paid' }, { bookingId: 'b2', orderId: 'ord_open' }]),
    paymentInfo: vi.fn(async () => ({ amount: 12, status: 'expired', revolutOrderId: 'ord_paid' })) }, { getOrder });
  const r = await handleStaffAction(d, 'admin', { action: 'reconcile-payments' });
  expect(r).toEqual({ status: 200, body: { checked: 2, confirmed: 1 } });
  expect(d.db.markPaid).toHaveBeenCalledTimes(1);
  expect(d.db.markPaid).toHaveBeenCalledWith('b1', 'revolut', 'ord_paid');
  expect((await handleStaffAction(d, 'desk', { action: 'reconcile-payments' })).status).toBe(403);
});
