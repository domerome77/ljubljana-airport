import { defaultSettings } from '../../src/api/mock/seed';
import { settingsError } from '../../src/domain/settings';

test('default settings are valid', () => {
  expect(settingsError(defaultSettings())).toBeNull();
});

test('empty (NaN), fractional and out-of-range values are rejected with a readable message', () => {
  const s = defaultSettings();
  expect(settingsError({ ...s, vatRate: Number.NaN })).toMatch(/VAT/);
  expect(settingsError({ ...s, holdMinutes: 7.5 })).toMatch(/whole number/);
  expect(settingsError({ ...s, holdMinutes: 2 })).toMatch(/5–60/);
  expect(settingsError({ ...s, maxPassengersOnline: 0 })).toMatch(/1–60/);
  expect(settingsError({ ...s, defaultSeatPrice: { ...s.defaultSeatPrice, 'LJU-BLED': Number.NaN } })).toMatch(/default seat price/);
  expect(settingsError({ ...s, minSeatPrice: 50, maxSeatPrice: 10 })).toMatch(/Minimum prices/);
  expect(settingsError({ ...s, groupDiscounts: [{ minPassengers: 3, percent: 80 }] })).toMatch(/0–50/);
});
