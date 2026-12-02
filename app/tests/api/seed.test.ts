import { demoState } from '../../src/api/mock/seed';
import { MockApi, memoryStorage } from '../../src/api/mock/MockApi';
import { STATE_KEY } from '../../src/api/mock/store';
import { localHm, localYmd } from '../../src/domain/time';

const NOW = '2026-12-02T08:00:00.000Z'; // 09:00 Ljubljana

test('today has rides on both routes from 10:00 until 22:00 local', () => {
  const s = demoState(NOW);
  for (const routeId of ['route-lj', 'route-bled']) {
    const today = s.departures.filter((d) => d.routeId === routeId && localYmd(d.departsAt) === '2026-12-02').map((d) => localHm(d.departsAt)).sort();
    expect(today.length).toBeGreaterThanOrEqual(5);
    expect(today[0] >= '10:00').toBe(true);
    expect(today.at(-1)! <= '22:00').toBe(true);
  }
  const lj = s.departures.filter((d) => d.routeId === 'route-lj' && localYmd(d.departsAt) === '2026-12-02').map((d) => localHm(d.departsAt));
  expect(lj).toContain('10:00');
  expect(lj).toContain('22:00');
});

test('tomorrow is on sale too', () => {
  const s = demoState(NOW);
  expect(s.departures.some((d) => localYmd(d.departsAt) === '2026-12-03')).toBe(true);
});

test('the past week has executed rides with paid, invoiced bookings', () => {
  const s = demoState(NOW);
  const past = s.departures.filter((d) => localYmd(d.departsAt) < '2026-12-02');
  expect(new Set(past.map((d) => localYmd(d.departsAt))).size).toBe(7);
  const pastIds = new Set(past.map((d) => d.id));
  const pastBookings = s.bookings.filter((b) => pastIds.has(b.departureId));
  expect(pastBookings.length).toBeGreaterThanOrEqual(20);
  expect(pastBookings.every((b) => b.status === 'paid' && /^\d{4}-\d{6}$/.test(b.invoiceNumber ?? ''))).toBe(true);
  expect(pastBookings.some((b) => b.product === 'private')).toBe(true);
  expect(pastBookings.some((b) => b.channel === 'desk')).toBe(true);
  expect(pastBookings.every((b) => b.paidAt! < s.departures.find((d) => d.id === b.departureId)!.departsAt)).toBe(true);
  const numbers = s.bookings.map((b) => b.invoiceNumber).filter(Boolean);
  expect(new Set(numbers).size).toBe(numbers.length);
});

test('seeded bookings never exceed a van capacity', () => {
  const s = demoState(NOW);
  for (const d of s.departures) {
    const taken = s.bookings.filter((b) => b.departureId === d.id).reduce((n, b) => n + b.seatsTaken, 0);
    expect(taken + d.blockedSeats).toBeLessThanOrEqual(d.capacity);
  }
});

test('demo data is re-seeded when it was created on an earlier day', async () => {
  const storage = memoryStorage();
  let now = '2026-12-01T08:00:00.000Z';
  new MockApi({ now: () => now, storage });
  const first = JSON.parse(storage.getItem(STATE_KEY)!);
  now = NOW;
  const api = new MockApi({ now: () => now, storage });
  expect(JSON.parse(storage.getItem(STATE_KEY)!).seededFor).toBe('2026-12-02');
  expect(first.seededFor).toBe('2026-12-01');
  expect((await api.listDepartures('LJU-LJ')).length).toBeGreaterThan(0);
});
