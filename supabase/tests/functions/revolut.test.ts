import { createHmac } from 'node:crypto';
import { vi } from 'vitest';
import { createRevolutOrder, verifyRevolutSignature, cancelRevolutOrder, getRevolutOrder, revolutBaseUrl } from '../../functions/_shared/revolut';

const secret = 'wsk_r59a4HfWVAKycbCaNO1RvgCJec02gRd8';
const body = '{"event": "ORDER_COMPLETED","order_id": "9fc01989-3f61-4484-a5d9-ffe768531be9","merchant_order_ext_ref": "Test #3928"}';
const ts = '1683650202360';
const sig = (b: string, t = ts, s = secret) => 'v1=' + createHmac('sha256', s).update(`v1.${t}.${b}`).digest('hex');

test('accepts a valid signature (also when several are sent)', async () => {
  expect(await verifyRevolutSignature(body, ts, sig(body), secret, Number(ts) + 1000)).toBe(true);
  expect(await verifyRevolutSignature(body, ts, `v1=${'0'.repeat(64)},${sig(body)}`, secret, Number(ts))).toBe(true);
});

test('rejects a tampered body, wrong secret or stale timestamp', async () => {
  expect(await verifyRevolutSignature(body + ' ', ts, sig(body), secret, Number(ts))).toBe(false);
  expect(await verifyRevolutSignature(body, ts, sig(body, ts, 'other'), secret, Number(ts))).toBe(false);
  expect(await verifyRevolutSignature(body, ts, sig(body), secret, Number(ts) + 5 * 60_000 + 1)).toBe(false);
  expect(await verifyRevolutSignature(body, ts, '', secret, Number(ts))).toBe(false);
});

test('createRevolutOrder sends minor units, version header, reference and redirect', async () => {
  const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: 'ord_1', token: 'tk', checkout_url: 'https://checkout.revolut.com/payment-link/tk' }), { status: 201 }));
  const r = await createRevolutOrder(
    { baseUrl: 'https://sandbox-merchant.revolut.com', secretKey: 'sk_test', apiVersion: '2026-09-22' },
    { amountMinor: 4000, currency: 'EUR', description: 'LJU → Bled', email: 'a@b.co', reference: 'LJU-ABC123', redirectUrl: 'https://x.test/#/booking/1?t=2', expireAfter: 'PT15M' },
    fetchImpl,
  );
  expect(r).toEqual({ id: 'ord_1', checkoutUrl: 'https://checkout.revolut.com/payment-link/tk' });
  const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('https://sandbox-merchant.revolut.com/api/orders');
  expect((init.headers as Record<string, string>)['Revolut-Api-Version']).toBe('2026-09-22');
  expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk_test');
  expect(JSON.parse(init.body as string)).toEqual({
    amount: 4000, currency: 'EUR', description: 'LJU → Bled', customer: { email: 'a@b.co' },
    merchant_order_data: { reference: 'LJU-ABC123' }, redirect_url: 'https://x.test/#/booking/1?t=2', expire_pending_after: 'PT15M',
  });
});

test('createRevolutOrder surfaces API errors', async () => {
  const fetchImpl = vi.fn(async () => new Response('{"code":"unauthenticated"}', { status: 401 }));
  await expect(createRevolutOrder({ baseUrl: 'https://m', secretKey: 'x', apiVersion: '2026-09-22' },
    { amountMinor: 1, currency: 'EUR', description: '', reference: 'r', redirectUrl: 'https://x' }, fetchImpl)).rejects.toThrow(/401/);
});

const cfg = { baseUrl: 'https://sandbox-merchant.revolut.com', secretKey: 'sk_test', apiVersion: '2026-09-22' };

test('getRevolutOrder reads state, amount (minor units) and currency', async () => {
  const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: 'ord_1', state: 'completed', amount: 1200, currency: 'EUR', extra: 1 }), { status: 200 }));
  expect(await getRevolutOrder(cfg, 'ord_1', fetchImpl as unknown as typeof fetch)).toEqual({ id: 'ord_1', state: 'completed', amountMinor: 1200, currency: 'EUR' });
  const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('https://sandbox-merchant.revolut.com/api/orders/ord_1');
  expect((init.headers as Record<string, string>)['Revolut-Api-Version']).toBe('2026-09-22');
});

test('cancelRevolutOrder posts to the cancel endpoint and surfaces errors', async () => {
  const ok = vi.fn(async () => new Response('{}', { status: 200 }));
  await cancelRevolutOrder(cfg, 'ord/1', ok as unknown as typeof fetch);
  expect((ok.mock.calls[0] as unknown as [string])[0]).toBe('https://sandbox-merchant.revolut.com/api/orders/ord%2F1/cancel');
  const bad = vi.fn(async () => new Response('nope', { status: 422 }));
  await expect(cancelRevolutOrder(cfg, 'ord_1', bad as unknown as typeof fetch)).rejects.toThrow('422');
});

test('REVOLUT_ENV must be exactly sandbox or production', () => {
  expect(revolutBaseUrl('production')).toBe('https://merchant.revolut.com');
  expect(revolutBaseUrl('sandbox')).toBe('https://sandbox-merchant.revolut.com');
  expect(() => revolutBaseUrl('prod')).toThrow(/REVOLUT_ENV/);
  expect(() => revolutBaseUrl(undefined)).toThrow(/REVOLUT_ENV/);
});
