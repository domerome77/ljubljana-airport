// Default settings (mirrored by the 0001 migration) and the daily demo timetable with sample bookings.
import { quotePrivate, quoteShared } from '../../domain/pricing';
import type { Booking, Departure, Route, RouteCode, Settings, Vehicle } from '../../domain/types';
import { addDaysYmd, localYmd, toUtcFromLocal } from '../../domain/time';
import { bookingRef, bookingToken, uuid } from '../ids';
import type { DemoState } from './store';

export function defaultSettings(): Settings {
  return {
    defaultSeatPrice: { 'LJU-LJ': 14, 'LJU-BLED': 25 },
    defaultPrivatePrice: { 'LJU-LJ': 70, 'LJU-BLED': 120 },
    tierTemplate: {
      'LJU-LJ': [{ seatCount: 3, pricePerSeat: 12 }, { seatCount: 3, pricePerSeat: 14 }],
      'LJU-BLED': [{ seatCount: 3, pricePerSeat: 22 }, { seatCount: 3, pricePerSeat: 25 }],
    },
    minSeatPrice: 5, maxSeatPrice: 60, minPrivatePrice: 30, maxPrivatePrice: 400,
    groupDiscounts: [{ minPassengers: 3, percent: 5 }, { minPassengers: 5, percent: 10 }],
    defaultSalesCloseMinutes: 10, holdMinutes: 15, maxPassengersOnline: 8, onlinePaymentsEnabled: true,
    company: {
      name: 'Markun Borut d.o.o.', address: 'Address to be provided', vatId: 'SI00000000', regNo: '0000000000',
      iban: 'SI56 0000 0000 0000 000', email: 'info@example.com', phone: '+386 00 000 000',
    },
    vatRate: 0.095, invoicePrefix: '',
    meetingPoint: {
      imageUrl: 'assets/meeting-point-lju.jpg',
      text: 'From the arrivals exit, turn right and walk along the terminal past the GoOpti info desk. Cross the road at the pedestrian crossing and turn left to the GoOpti shuttle points 1–2 (departures to Ljubljana and Bled) — about 3 minutes. Look for the plate on your ticket.',
    },
    supportPhone: '+386 00 000 000',
  };
}

export function baseRoutes(): Route[] {
  return [
    { id: 'route-lj', code: 'LJU-LJ', name: 'Ljubljana Airport → Ljubljana', destinationLabel: 'Ljubljana — any address', active: true },
    { id: 'route-bled', code: 'LJU-BLED', name: 'Ljubljana Airport → Bled', destinationLabel: 'Bled — any address', active: true },
  ];
}

export function emptyState(): DemoState {
  return {
    version: 1,
    routes: baseRoutes(),
    vehicles: [],
    departures: [],
    bookings: [],
    settings: defaultSettings(),
    staff: [
      { id: 'staff-admin', email: 'admin@demo', role: 'admin', displayName: 'Demo Admin', password: 'demo' },
      { id: 'staff-desk', email: 'desk@demo', role: 'desk', displayName: 'Demo Desk', password: 'demo' },
    ],
    counters: {},
    emailLog: [],
    seededFor: null,
  };
}

const NAMES = ['Emma Schneider', 'Luca Rossi', 'Sophie Martin', 'Jan Novak', 'Olivia Smith', 'Mateo García', 'Ana Kovač', 'Noah Müller',
  'Mia Johansson', 'Lukas Horvat', 'Chloé Dubois', 'Tomaž Zupan', 'Isabella Bianchi', 'Jakob Kranjc', 'Hannah Weber', 'Marco Ferrari',
  'Eva Petek', 'Liam O\'Brien', 'Nina Vidmar', 'Daniel Fischer'];

const TIMETABLE: Record<RouteCode, string[]> = {
  'LJU-LJ': ['10:00', '11:00', '12:00', '13:00', '14:00', '15:30', '17:00', '18:30', '20:00', '21:00', '22:00'],
  'LJU-BLED': ['10:30', '12:30', '14:30', '16:30', '18:30', '20:30'],
};

/**
 * Realistic demo data, relative to "now" in Ljubljana:
 * - the past 7 days: executed rides with paid, invoiced bookings (web + desk, some private),
 * - today 10:00–22:00 (rides already gone show as departed), and tomorrow on sale.
 */
export function demoState(nowIso: string): DemoState {
  const s = emptyState();
  const vehicles: Vehicle[] = [
    { id: uuid(), internalName: 'Kombi 1', plate: 'LJ-AB-123', seats: 8, active: true },
    { id: uuid(), internalName: 'Kombi 2', plate: 'LJ-CD-456', seats: 8, active: true },
    { id: uuid(), internalName: 'Vito', plate: 'LJ-EF-789', seats: 6, active: true },
  ];
  s.vehicles = vehicles;
  const today = localYmd(nowIso);
  const now = Date.parse(nowIso);
  const days = [-7, -6, -5, -4, -3, -2, -1, 0, 1].map((n) => addDaysYmd(today, n));
  let i = 0; // departure counter
  let j = 0; // booking counter
  for (const day of days) {
    const past = day < today;
    for (const route of s.routes) {
      for (const t of TIMETABLE[route.code]) {
        const departsAt = toUtcFromLocal(day, t);
        const v = vehicles[i % vehicles.length];
        const blocked = !past && i % 5 === 2 ? 2 : 0;
        const dep: Departure = {
          id: uuid(), routeId: route.id, vehicleId: v.id, departsAt, capacity: v.seats, sellShared: true, sellPrivate: true,
          privatePrice: null, salesCloseMinutes: s.settings.defaultSalesCloseMinutes, blockedSeats: blocked,
          blockedNote: blocked ? 'Sold via GoOpti' : undefined, status: 'scheduled', tiers: s.settings.tierTemplate[route.code].map((x) => ({ ...x })),
        };
        s.departures.push(dep);
        const gone = Date.parse(departsAt) <= now;
        if (past || gone) {
          if (i % 9 === 4) {
            s.bookings.push(seedBooking(s, dep, 'private', Math.min(4, dep.capacity), 0, j++, now));
          } else {
            let taken = 0;
            for (const group of [[3, 2], [2, 1, 2], [4, 1], [1, 2, 2, 1], [2, 3], [5, 1]][i % 6]) {
              if (taken + group > dep.capacity - blocked) break;
              s.bookings.push(seedBooking(s, dep, 'shared', group, taken, j++, now));
              taken += group;
            }
          }
        } else {
          const sold = [0, 3, 1, 5, 0, 2][i % 6];
          if (sold > 0) s.bookings.push(seedBooking(s, dep, 'shared', Math.min(sold, dep.capacity - blocked), 0, j++, now));
        }
        i++;
      }
    }
  }
  // invoice numbers in payment order, like the real system
  const year = today.slice(0, 4);
  let n = 0;
  for (const b of [...s.bookings].sort((a, c) => a.paidAt!.localeCompare(c.paidAt!))) b.invoiceNumber = `${year}-${String(++n).padStart(6, '0')}`;
  s.counters[`invoice-${year}`] = n;
  s.seededFor = today;
  return s;
}

function seedBooking(s: DemoState, dep: Departure, product: 'shared' | 'private', passengers: number, takenBefore: number, i: number, now: number): Booking {
  const code = s.routes.find((r) => r.id === dep.routeId)!.code;
  const q = product === 'private'
    ? quotePrivate(s.settings.defaultPrivatePrice[code])
    : quoteShared(dep.tiers, s.settings.defaultSeatPrice[code], takenBefore, passengers, s.settings.groupDiscounts);
  const leadHours = [2, 5, 20, 40, 1, 8][i % 6];
  const paidAt = new Date(Math.min(now, Date.parse(dep.departsAt) - leadHours * 3_600_000)).toISOString();
  const name = NAMES[i % NAMES.length];
  const desk = i % 3 === 1;
  return {
    id: uuid(), ref: bookingRef(), token: bookingToken(), departureId: dep.id, product, passengers,
    seatsTaken: product === 'private' ? dep.capacity : passengers, amount: q.amount, breakdown: q.lines,
    buyer: { name, email: desk && i % 2 ? undefined : `${name.split(' ')[0].toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}${i}@example.com` },
    channel: desk ? 'desk' : 'web', status: 'paid', holdExpiresAt: null,
    paymentMethod: desk ? (i % 2 ? 'desk_cash' : 'desk_card') : 'revolut', paidAt, createdAt: paidAt,
    invoiceNumber: null, creditNoteNumber: null,
  };
}
