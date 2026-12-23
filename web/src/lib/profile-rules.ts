import type { Currency } from './money';
import { formatExact } from './money';
import type { WeeklyHour } from './time';

/** What a coach's profile needs. No database here, so the forms in the browser and the server use the same rules. */
export const PROFILE = { name: 30, bio: 500, credentials: 3, credential: 80 } as const;
export const LANGUAGES = ['English', 'Mandarin', 'Malay', 'Filipino', 'Tamil', 'Cantonese', 'Hokkien', 'Teochew', 'Cebuano', 'Indonesian', 'Thai', 'Vietnamese', 'Burmese', 'Khmer', 'Lao', 'Hindi', 'Japanese', 'Korean'] as const;
export const STEPS = ['about', 'photos', 'hours', 'prices', 'showcase'] as const;
export type Step = (typeof STEPS)[number];
export const STEP_NAMES: Record<Step, string> = { about: 'About you', photos: 'Photo and banner', hours: 'Your hours', prices: 'Games and prices', showcase: 'Showcase' };

/** A price typed in whole units, like 45 or 1,850.50, in minor units. Null if it isn't an amount. */
export function readPrice(typed: string, c: Currency): number | null {
  const m = typed.replace(/[\s,]/g, '').match(/^(\d{1,7})(?:\.(\d+))?$/);
  if (!m || (m[2] ?? '').length > c.minorDigits) return null;
  return Number(m[1]! + (m[2] ?? '').padEnd(c.minorDigits, '0'));
}
/** 45, or 45.50: how a price reads in its box. */
export const typedPrice = (minor: number, c: Currency) => { const n = minor / 10 ** c.minorDigits; return Number.isInteger(n) ? String(n) : n.toFixed(c.minorDigits); };
/** A slipped finger rather than a rate: a hundred times the least. */
export const mostPrice = (floor: number) => floor * 100;
export function priceProblem(typed: string, c: Currency, floor: number): string | null {
  const n = readPrice(typed, c);
  if (n === null) return 'Enter an amount in numbers, like 45.';
  if (n < floor) return `The lowest price for a session is ${formatExact(floor, c)}.`;
  return n > mostPrice(floor) ? `The highest price for a session is ${formatExact(mostPrice(floor), c)}.` : null;
}

export const WEEK = [['Monday', 1], ['Tuesday', 2], ['Wednesday', 3], ['Thursday', 4], ['Friday', 5], ['Saturday', 6], ['Sunday', 0]] as const;
/** From one hour until another, which isn't included. `to` can be 24, midnight. */
export type Range = { from: number; to: number };
export const rangesOf = (weekly: WeeklyHour[], weekday: number): Range[] => {
  const out: Range[] = [];
  for (const h of weekly.filter((w) => w.weekday === weekday).map((w) => w.hour).sort((a, b) => a - b)) if (out.at(-1)?.to === h) out.at(-1)!.to = h + 1; else out.push({ from: h, to: h + 1 });
  return out;
};
/** Reads "1-19-22": Mondays from 19:00 to 22:00. Anything else is left out, and an hour given twice counts once. */
export function readHours(typed: string[]): WeeklyHour[] {
  const all = new Map<number, WeeklyHour>();
  for (const t of typed.slice(0, 200)) {
    const m = t.match(/^([0-6])-(\d{1,2})-(\d{1,2})$/), [weekday, from, to] = m ? m.slice(1).map(Number) as [number, number, number] : [0, 0, 0];
    if (to <= 24) for (let hour = from; hour < to; hour++) all.set(weekday * 24 + hour, { weekday, hour });
  }
  return [...all.values()];
}
export const clockOf = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
/** One line of text without anything hidden in it. */
export const oneLine = (s: unknown) => String(s ?? '').normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().replace(/\s+/g, ' ');
