import { DESK, freshDb } from './setup';

const webHold = `select hold_seats($1,'shared',1,'{"name":"C","email":"c@example.com"}','web')`;

test('payment_status is public and follows the setting', async () => {
  const t = await freshDb();
  expect(await t.one('anon', 'select payment_status() as s')).toEqual({ s: { onlinePaymentsEnabled: true } });
  await t.db.query(`update settings set data = jsonb_set(data, '{onlinePaymentsEnabled}', 'false') where id = 1`);
  expect(await t.one('anon', 'select payment_status() as s')).toEqual({ s: { onlinePaymentsEnabled: false } });
});

test('payments off: web holds refused, desk sales still work', async () => {
  const t = await freshDb();
  const dep = await t.departure({ vehicleId: await t.vehicle(8) });
  await t.db.query(`update settings set data = jsonb_set(data, '{onlinePaymentsEnabled}', 'false') where id = 1`);
  expect(await t.code('anon', webHold, [dep])).toBe('PAYMENTS_OFF');
  expect(await t.code('authenticated', `select desk_book($1,'shared',1,'{"name":"Walk In"}','desk_cash')`, [dep], DESK)).toBe('OK');
});
