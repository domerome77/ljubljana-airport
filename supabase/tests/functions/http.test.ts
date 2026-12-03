import { corsFor, json } from '../../functions/_shared/http';

test('CORS allows only the site origin taken from PUBLIC_BASE_URL', () => {
  expect(corsFor('https://domerome77.github.io/ljubljana-airport/GoOpti-brnik-nov24/')['Access-Control-Allow-Origin']).toBe('https://domerome77.github.io');
  expect(corsFor(undefined)['Access-Control-Allow-Origin']).toBe('null');
  expect(corsFor('not a url')['Access-Control-Allow-Origin']).toBe('null');
});

test('json() sets status, JSON content type and CORS headers', async () => {
  const r = json(409, { code: 'SOLD_OUT' });
  expect(r.status).toBe(409);
  expect(r.headers.get('Content-Type')).toBe('application/json');
  expect(r.headers.get('Access-Control-Allow-Origin')).not.toBe('*');
  expect(await r.json()).toEqual({ code: 'SOLD_OUT' });
});
