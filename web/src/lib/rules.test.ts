import { describe, expect, it } from 'vitest';
import { charge, formatExact, formatPrice, payout, settle, type Currency } from './money';
import { canBook, canJoin, canReschedule, cancelResult, formatLeft, formatWhen, freeTimes, HOUR, MINUTE, replyBy, zoneDifference } from './time';

const SGD: Currency = { code: 'SGD', symbol: 'S$', minorDigits: 2, displayStep: 1, perSgd: 1 };
const PHP: Currency = { code: 'PHP', symbol: '₱', minorDigits: 2, displayStep: 10, perSgd: 42.8 };
const MYR: Currency = { code: 'MYR', symbol: 'RM', minorDigits: 2, displayStep: 1, perSgd: 3.48 };
const IDR: Currency = { code: 'IDR', symbol: 'Rp', minorDigits: 0, displayStep: 1000, perSgd: 12500 };

describe('money, against the amounts in DECISIONS.md', () => {
  it('Kairo, ₱1,850', () => {
    expect(charge(185000)).toEqual({ price: 185000, fee: 11100, total: 196100 });
    expect(payout(185000)).toEqual({ price: 185000, commission: 22200, payout: 162800 });
    expect(settle.split(185000)).toEqual({ gamerRefund: 92500, coachPayout: 81400 });
    expect(settle.refunded(185000, 11100)).toEqual({ gamerRefund: 196100, coachPayout: 0 });
  });
  it('Vexa, S$45', () => {
    expect(charge(4500).total).toBe(4770);
    expect(payout(4500).payout).toBe(3960);
    expect(settle.split(4500)).toEqual({ gamerRefund: 2250, coachPayout: 1980 });
  });
  it('never pays out more than came in, at any price', () => {
    for (let p = 1000; p < 4000; p++) {
      const { total, fee } = charge(p);
      for (const s of [settle.paid(p), settle.refunded(p, fee), settle.split(p)]) {
        expect(s.gamerRefund + s.coachPayout).toBeLessThanOrEqual(total);
        expect(Number.isInteger(s.gamerRefund) && Number.isInteger(s.coachPayout)).toBe(true);
      }
    }
  });
  it('shows prices as the mockups do', () => {
    expect(formatExact(196100, PHP)).toBe('₱1,961.00');
    expect(formatExact(15900, MYR)).toBe('RM 159.00');
    expect(formatPrice(4500, SGD, SGD)).toEqual({ text: 'S$45', approx: false });
    expect(formatPrice(185000, PHP, SGD)).toEqual({ text: 'S$43', approx: true });
    expect(formatPrice(210000, PHP, SGD).text).toBe('S$49');
    expect(formatPrice(12000, MYR, SGD).text).toBe('S$34');
    expect(formatPrice(4500, SGD, IDR).text).toBe('Rp 563,000');
    expect(formatPrice(4550, SGD, SGD).text).toBe('S$45.50');
  });
});

describe('time limits', () => {
  const start = new Date('2026-10-07T12:00:00Z'); // Wed 7 Oct, 20:00 SGT
  const before = (ms: number) => new Date(start.getTime() - ms);
  it('cancelling: full refund up to exactly an hour before, then a split', () => {
    expect(cancelResult(before(HOUR), start, 'gamer')).toBe('refunded');
    expect(cancelResult(before(HOUR - 1), start, 'gamer')).toBe('split');
    expect(cancelResult(before(1), start, 'coach')).toBe('refunded');
    expect(cancelResult(before(1), start, 'gamer', true)).toBe('refunded');
    expect(cancelResult(start, start, 'coach')).toBeNull();
  });
  it('booking: 2 hours to 4 weeks ahead', () => {
    expect(canBook(before(2 * HOUR), start)).toBe(true);
    expect(canBook(before(2 * HOUR - 1), start)).toBe(false);
    expect(canBook(before(28 * 24 * HOUR + 1), start)).toBe(false);
  });
  it('new times close at 24 hours; joining opens at 10 minutes and shuts at the end', () => {
    expect(canReschedule(before(24 * HOUR), start)).toBe(true);
    expect(canReschedule(before(24 * HOUR - 1), start)).toBe(false);
    expect(canJoin(before(10 * MINUTE), start)).toBe(true);
    expect(canJoin(before(10 * MINUTE + 1), start)).toBe(false);
    expect(canJoin(before(-HOUR), start)).toBe(false);
  });
  it('a request lapses at 48 hours or 12 hours before the start, whichever is first', () => {
    expect(replyBy(before(96 * HOUR), start)).toEqual(before(48 * HOUR));
    expect(replyBy(before(30 * HOUR), start)).toEqual(before(12 * HOUR));
  });
  it('reads in the viewer’s zone', () => {
    expect(formatWhen(start, 'Asia/Singapore', before(HOUR))).toBe('Today, 20:00 SGT');
    expect(formatWhen(start, 'Asia/Jakarta', before(24 * HOUR))).toBe('Tomorrow, 19:00 WIB');
    expect(formatWhen(start, 'Asia/Yangon', before(72 * HOUR))).toBe('Wed 7 Oct, 18:30 MMT');
    expect(zoneDifference('Asia/Jakarta', 'Asia/Manila')).toBe('1 hour behind you');
    expect(zoneDifference('Asia/Manila', 'Asia/Singapore')).toBe('same time as you');
    expect(formatLeft(29 * HOUR + 38 * MINUTE)).toBe('29h 38m');
  });
});

describe('free times', () => {
  const now = new Date('2026-10-05T06:12:00Z'); // Mon 5 Oct, 14:12 in Manila
  const evenings = [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => [16, 19, 20].map((hour) => ({ weekday, hour })));
  const free = freeTimes(evenings, 'Asia/Manila', [new Date('2026-10-05T12:00:00Z')], now);
  it('skips hours under 2 hours away and hours already taken', () => {
    expect(free[0]).toEqual(new Date('2026-10-05T11:00:00Z')); // 19:00; 16:00 is too soon
    expect(free[1]).toEqual(new Date('2026-10-06T08:00:00Z')); // 20:00 is taken
  });
  it('stops after 4 weeks', () => expect(free.every((d) => canBook(now, d))).toBe(true));
  it('uses the coach’s weekday, not the UTC one', () => {
    const [first] = freeTimes([{ weekday: 2, hour: 1 }], 'Asia/Manila', [], now);
    expect(first).toEqual(new Date('2026-10-05T17:00:00Z')); // Tuesday 01:00 in Manila is still Monday in UTC
  });
});
