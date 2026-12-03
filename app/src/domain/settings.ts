// Validation of the admin settings document. Mirrors the `_check_settings` trigger in
// supabase/migrations/0002_functions.sql so the admin sees a clear message before saving (and the demo API refuses the same values).
import type { RouteCode, Settings } from './types';

const ROUTES: RouteCode[] = ['LJU-LJ', 'LJU-BLED'];
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** First problem found, or null when the settings are valid. */
export function settingsError(s: Settings): string | null {
  const numbers: [keyof Settings, string][] = [
    ['holdMinutes', 'Seat hold'], ['maxPassengersOnline', 'Max passengers online'], ['defaultSalesCloseMinutes', 'Default sales close'],
    ['vatRate', 'VAT rate'], ['minSeatPrice', 'Minimum seat price'], ['maxSeatPrice', 'Maximum seat price'],
    ['minPrivatePrice', 'Minimum private price'], ['maxPrivatePrice', 'Maximum private price'],
  ];
  for (const [k, label] of numbers) if (!isNum(s[k])) return `${label} must be a number`;
  for (const k of ['holdMinutes', 'maxPassengersOnline', 'defaultSalesCloseMinutes'] as const) {
    if (!Number.isInteger(s[k])) return `${k === 'holdMinutes' ? 'Seat hold' : k === 'maxPassengersOnline' ? 'Max passengers online' : 'Default sales close'} must be a whole number`;
  }
  for (const r of ROUTES) {
    if (!isNum(s.defaultSeatPrice[r]) || !isNum(s.defaultPrivatePrice[r])) return 'Every route needs a default seat price and private price';
  }
  if (s.holdMinutes < 5 || s.holdMinutes > 60) return 'Seat hold must be 5–60 minutes';
  if (s.vatRate < 0 || s.vatRate > 0.3) return 'VAT rate must be between 0 % and 30 %';
  if (s.maxPassengersOnline < 1 || s.maxPassengersOnline > 60) return 'Max passengers online must be 1–60';
  if (s.defaultSalesCloseMinutes < 0 || s.defaultSalesCloseMinutes > 240) return 'Sales close must be 0–240 minutes';
  if (s.minSeatPrice < 0 || s.minSeatPrice > s.maxSeatPrice || s.minPrivatePrice < 0 || s.minPrivatePrice > s.maxPrivatePrice) {
    return 'Minimum prices must be at least 0 and not above the maximum';
  }
  if (s.groupDiscounts.some((g) => !isNum(g.percent) || g.percent < 0 || g.percent > 50)) return 'Group discounts must be 0–50 %';
  return null;
}
