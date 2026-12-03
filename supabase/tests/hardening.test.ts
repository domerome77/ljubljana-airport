// Regression tests for the production hardening pass (docs/hardening-plan.md).
import { ADMIN, DESK, freshDb } from './setup';

async function paidBooking(seats = 8) {
  const t = await freshDb();
  const dep = await t.departure({ vehicleId: await t.vehicle(seats) });
  const h = await t.hold(dep, 1);
  await t.db.query(`select mark_paid($1, 'revolut', 'ord_1')`, [h.booking_id]);
  return { t, dep, id: h.booking_id };
}

test('claim_revolut_order: first order wins, later calls get the stored one; service role only', async () => {
  const t = await freshDb();
  const h = await t.hold(await t.departure({ vehicleId: await t.vehicle() }), 1);
  const claim = (o: string) => t.one<{ c: { orderId: string; checkoutUrl: string } }>('service_role',
    `select claim_revolut_order($1, $2, $3) as c`, [h.booking_id, o, `https://pay/${o}`]).then((r) => r.c);
  expect(await claim('ord_A')).toEqual({ orderId: 'ord_A', checkoutUrl: 'https://pay/ord_A' });
  expect(await claim('ord_B')).toEqual({ orderId: 'ord_A', checkoutUrl: 'https://pay/ord_A' });
  expect(await t.code('anon', `select claim_revolut_order($1, 'x', 'y')`, [h.booking_id])).toMatch(/permission denied/);
});

test('a webhook retry for a paid-then-cancelled booking is a no-op (no 500 loop, no second invoice)', async () => {
  const { t, id } = await paidBooking();
  await t.as('authenticated', 'select cancel_booking($1)', [id], ADMIN);
  const r = await t.one<{ r: { alreadyPaid: boolean; booking: { status: string } } }>('service_role', `select mark_paid($1, 'revolut', 'ord_1') as r`, [id]);
  expect(r.r.alreadyPaid).toBe(true);
  expect(r.r.booking.status).toBe('cancelled');
  expect((await t.db.query(`select count(*)::int as n from invoices where booking_id = $1 and kind = 'invoice'`, [id])).rows[0]).toEqual({ n: 1 });
});

test('the public view says a payment was started, so a late webhook is not shown as "no money taken"', async () => {
  const t = await freshDb();
  const h = await t.hold(await t.departure({ vehicleId: await t.vehicle() }), 1);
  await t.db.query(`select claim_revolut_order($1, 'ord_A', 'https://pay')`, [h.booking_id]);
  await t.db.query(`update bookings set hold_expires_at = now() - interval '1 minute' where id = $1`, [h.booking_id]);
  const v = await t.one<{ v: { status: string; paymentStarted: boolean } }>('anon', 'select get_booking_public($1, $2) as v', [h.booking_id, h.token]);
  expect(v.v).toMatchObject({ status: 'expired', paymentStarted: true });
});

test('payment_alerts are recorded by the service role and readable only by admins', async () => {
  const t = await freshDb();
  await t.db.query(`insert into payment_alerts (booking_id, kind, details) values (null, 'duplicate_payment', '{"orderId":"ord_2"}')`);
  expect(await t.as('authenticated', 'select kind from payment_alerts', [], ADMIN)).toEqual([{ kind: 'duplicate_payment' }]);
  expect(await t.as('authenticated', 'select kind from payment_alerts', [], DESK)).toEqual([]);
  expect(await t.code('anon', 'select * from payment_alerts')).toMatch(/permission denied/);
});

test('no sales while the issuer company data is still the placeholder', async () => {
  const t = await freshDb({ placeholderCompany: true });
  const dep = await t.departure({ vehicleId: await t.vehicle() });
  expect(await t.code('anon', `select hold_seats($1,'shared',1,'{"name":"C","email":"c@example.com"}','web')`, [dep])).toBe('PAYMENTS_OFF');
  expect(await t.code('authenticated', `select desk_book($1,'shared',1,'{"name":"W"}'::jsonb,'desk_cash')`, [dep], DESK)).toBe('PAYMENTS_OFF');
});

test('buyer input is bounded and the company block must have the right shape', async () => {
  const t = await freshDb();
  const dep = await t.departure({ vehicleId: await t.vehicle() });
  const hold = (buyer: unknown) => t.code('anon', `select hold_seats($1,'shared',1,$2::jsonb,'web')`, [dep, JSON.stringify(buyer)]);
  expect(await hold({ name: 'x'.repeat(121), email: 'a@example.com' })).toBe('INVALID');
  expect(await hold({ name: 'Ana', email: 'a@example.com', phone: '1'.repeat(41) })).toBe('INVALID');
  expect(await hold({ name: 'Ana', email: 'a@example.com', company: 'ACME' })).toBe('INVALID');
  expect(await hold({ name: 'Ana', email: 'a@example.com', company: { name: 'ACME', address: '', vatId: 'SI1' } })).toBe('INVALID');
  expect(await hold({ name: 'Ana', email: 'a@example.com', company: { name: 'ACME', address: 'Main 1', vatId: 'SI1' }, extra: 'x' })).toBe('OK');
});

test('move_booking only to a scheduled, future departure of the same route; own seats do not count', async () => {
  const { t, dep, id } = await paidBooking(1);
  const v2 = await t.vehicle(8, 'LJ-ZZ-999');
  const cancelled = await t.departure({ vehicleId: v2 });
  await t.db.query(`update departures set status = 'cancelled' where id = $1`, [cancelled]);
  const past = await t.departure({ vehicleId: v2, inMinutes: -30 });
  const ok = await t.departure({ vehicleId: v2, inMinutes: 300 });
  const move = (to: string) => t.code('authenticated', 'select move_booking($1, $2)', [id, to], ADMIN);
  expect(await move(cancelled)).toBe('INVALID');
  expect(await move(past)).toBe('INVALID');
  expect(await move(dep)).toBe('OK'); // same 1-seat van: the booking's own seat is not counted against it
  expect(await move(ok)).toBe('OK');
});

test('departure prices must be complete: a tier without a price is refused', async () => {
  const t = await freshDb();
  const v = await t.vehicle();
  const save = (tiers: unknown) => t.code('authenticated', 'select save_departure($1::jsonb)',
    [JSON.stringify({ routeId: 'route-lj', vehicleId: v, departsAt: new Date(Date.now() + 7_200_000).toISOString(), tiers })], ADMIN);
  expect(await save([{ seatCount: 3 }])).toBe('INVALID');
  expect(await save({ seatCount: 3, pricePerSeat: 12 })).toBe('INVALID');
  expect(await save([{ seatCount: 3, pricePerSeat: 12 }])).toBe('OK');
});

test('repeat_departure needs weekdays and does not create duplicates', async () => {
  const t = await freshDb();
  const dep = await t.departure({ vehicleId: await t.vehicle(), inMinutes: 60 * 24 });
  const repeat = (days: string) => t.one<{ n: number }>('authenticated', `select repeat_departure($1, current_date + 2, current_date + 8, ${days}) as n`, [dep], ADMIN);
  expect(await t.code('authenticated', 'select repeat_departure($1, current_date + 2, current_date + 8, null)', [dep], ADMIN)).toBe('INVALID');
  expect(await t.code('authenticated', `select repeat_departure($1, current_date + 2, current_date + 8, '{}')`, [dep], ADMIN)).toBe('INVALID');
  expect((await repeat(`'{1,2,3,4,5,6,7}'`)).n).toBe(7);
  expect((await repeat(`'{1,2,3,4,5,6,7}'`)).n).toBe(0);
});

test('settings are validated on save', async () => {
  const t = await freshDb();
  const set = (path: string, value: string) => t.code('authenticated', `update settings set data = jsonb_set(data, '{${path}}', '${value}') where id = 1`, [], ADMIN);
  expect(await set('holdMinutes', '0')).toBe('INVALID');
  expect(await set('vatRate', '9.5')).toBe('INVALID');
  expect(await set('maxPassengersOnline', '0')).toBe('INVALID');
  expect(await set('holdMinutes', '20')).toBe('OK');
});

test('lookups used by the webhook and email retries are indexed', async () => {
  const t = await freshDb();
  const idx = (await t.db.query<{ indexdef: string }>(`select indexdef from pg_indexes where schemaname = 'public'`)).rows.map((r) => r.indexdef).join('\n');
  expect(idx).toMatch(/bookings.*revolut_order_id/);
  expect(idx).toMatch(/email_log.*booking_id/);
});

test('admins can resolve payment alerts; desk cannot', async () => {
  const t = await freshDb();
  const { rows } = await t.db.query<{ id: string }>(`insert into payment_alerts (kind) values ('overbooked') returning id`);
  expect(await t.as('authenticated', 'update payment_alerts set resolved_at = now() where id = $1 returning id', [rows[0].id], DESK)).toEqual([]);
  expect(await t.as('authenticated', 'update payment_alerts set resolved_at = now() where id = $1 returning id', [rows[0].id], ADMIN)).toHaveLength(1);
  expect(await t.code('authenticated', `update payment_alerts set kind = 'overbooked' where id = $1`, [rows[0].id], ADMIN)).toMatch(/permission denied/);
});

test('settings: empty or fractional values are refused (they would break invoices and holds)', async () => {
  const t = await freshDb();
  const set = (path: string, value: string) => t.code('authenticated', `update settings set data = jsonb_set(data, '{${path}}', '${value}') where id = 1`, [], ADMIN);
  expect(await set('vatRate', 'null')).toBe('INVALID');
  expect(await set('holdMinutes', 'null')).toBe('INVALID');
  expect(await set('holdMinutes', '7.5')).toBe('INVALID');
  expect(await set('maxPassengersOnline', '"8"')).toBe('INVALID');
  expect(await set('defaultSalesCloseMinutes', '2.5')).toBe('INVALID');
  expect(await set('defaultSeatPrice', '{"LJU-LJ": null, "LJU-BLED": 25}')).toBe('INVALID');
});

test('only name/address/vatId of the buyer company are stored', async () => {
  const t = await freshDb();
  const dep = await t.departure({ vehicleId: await t.vehicle() });
  const h = await t.one<{ r: { booking_id: string } }>('anon', `select hold_seats($1,'shared',1,$2::jsonb,'web') as r`,
    [dep, JSON.stringify({ name: 'Ana', email: 'a@example.com', company: { name: 'ACME', address: 'Main 1', vatId: 'SI1', junk: 'x'.repeat(5000) } })]);
  const { rows } = await t.db.query<{ c: unknown }>(`select buyer->'company' as c from bookings where id = $1`, [h.r.booking_id]);
  expect(rows[0].c).toEqual({ name: 'ACME', address: 'Main 1', vatId: 'SI1' });
});

test('unconfirmed_payments lists bookings with a Revolut order but no payment (service role only)', async () => {
  const t = await freshDb();
  const dep = await t.departure({ vehicleId: await t.vehicle() });
  const a = await t.hold(dep, 1, { email: 'a@example.com' });
  const b = await t.hold(dep, 1, { email: 'b@example.com' });
  await t.db.query(`select claim_revolut_order($1, 'ord_A', 'u')`, [a.booking_id]);
  await t.db.query(`update bookings set status = 'expired' where id = $1`, [a.booking_id]);
  void b;
  expect(await t.as('service_role', 'select * from unconfirmed_payments()')).toEqual([{ booking_id: a.booking_id, order_id: 'ord_A' }]);
  expect(await t.code('authenticated', 'select * from unconfirmed_payments()', [], ADMIN)).toMatch(/permission denied/);
});
