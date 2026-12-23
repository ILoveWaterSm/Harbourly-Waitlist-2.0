import { describe, expect, it } from 'vitest';
import { browseHref, findCoaches, readFilters, type Listed } from './browse';
import { amountIn, charge, formatExact, formatPrice, payout, priceSteps, settle, type Currency } from './money';
import { canBook, canJoin, canReschedule, cancelResult, formatLeft, formatSession, formatWhen, freeTimes, HOUR, inWords, MINUTE, replyBy, weeksOf, zoneDifference } from './time';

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
    expect(settle.split(4500, 0.1)).toEqual({ gamerRefund: 2250, coachPayout: 2025 }); // a booking keeps the rate it was made at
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
    expect(formatSession(start, 'Asia/Singapore')).toBe('Wed 7 Oct, 20:00–21:00 SGT');
    expect([30 * MINUTE, HOUR, 72 * HOUR, 30 * 24 * HOUR].map(inWords)).toEqual(['30 minutes', '1 hour', '72 hours', '30 days']);
    expect(formatLeft(29 * HOUR + 38 * MINUTE)).toBe('29h 38m'); expect(formatLeft(72 * HOUR - 1)).toBe('71h 59m'); expect(formatLeft(100 * HOUR)).toBe('4 days');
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

describe('weeks to choose from', () => {
  const now = new Date('2026-10-05T06:12:00Z');
  it('runs from today to four weeks ahead, by the viewer’s days', () => {
    const weeks = weeksOf([new Date('2026-10-05T17:00:00Z'), new Date('2026-11-02T06:00:00Z')], 'Asia/Singapore', now);
    expect(weeks.map((w) => w.label)).toEqual(['5–11 Oct', '12–18 Oct', '19–25 Oct', '26 Oct–1 Nov', '2 Nov']);
    expect(weeks[0]!.days[0]).toEqual({ label: 'Today', times: [] });
    expect(weeks[0]!.days[1]).toEqual({ label: 'Tue 6 Oct', times: [{ at: '2026-10-05T17:00:00.000Z', clock: '01:00' }] }); // still Monday in UTC
    expect(weeks.map((w) => w.free)).toEqual([1, 0, 0, 0, 1]);
  });
  it('never leaves out a time that can be booked', () => {
    const every = [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => Array.from({ length: 24 }, (_, hour) => ({ weekday, hour })));
    for (const zone of ['Asia/Singapore', 'Asia/Yangon', 'Asia/Jakarta']) for (let h = 0; h < 24; h++) {
      const at = new Date(now.getTime() + h * HOUR), free = freeTimes(every, 'Asia/Manila', [], at);
      expect(weeksOf(free, zone, at).reduce((n, w) => n + w.free, 0)).toBe(free.length);
    }
  });
});

describe('browse', () => {
  const games = [{ id: 'valorant', name: 'Valorant' }, { id: 'riftbound', name: 'Riftbound' }];
  const all = new Map([SGD, PHP, MYR, IDR].map((c) => [c.code, c]));
  const coach = (username: string, currency: string, rating: number | null, reviews: number, prices: Record<string, number>): Listed =>
    ({ username, currency, rating, reviews, games: Object.entries(prices).map(([gameId, price]) => ({ gameId, game: gameId, rank: 'x', price })) });
  const cast = [coach('a', 'SGD', 4.5, 11, { valorant: 4000, riftbound: 3800 }), coach('b', 'PHP', 4.9, 5, { valorant: 185000 }), coach('c', 'MYR', null, 0, { riftbound: 11000 })];
  const find = (q: Record<string, string>) => findCoaches(cast, readFilters(q, games, SGD), all, SGD);
  const names = (q: Record<string, string>) => find(q).matches.map((m) => m.coach.username).join('');
  it('sorts by converted price, rating, then reviews, with unrated coaches last', () => {
    expect(names({})).toBe('cab');
    expect(names({ sort: 'rating' })).toBe('bac');
    expect(names({ sort: 'reviews' })).toBe('abc');
  });
  it('uses the chosen game’s price, or the cheapest', () => {
    expect(find({}).matches[1]).toMatchObject({ listing: { gameId: 'riftbound' }, others: 1 });
    expect(find({ game: 'valorant' }).matches[0]).toMatchObject({ listing: { price: 4000 } });
  });
  it('limits by the price people see, and remembers the lowest', () => {
    expect(names({ max: '40' })).toBe('ca');
    expect(names({ game: 'valorant', max: '30' })).toBe('');
    expect(find({ game: 'valorant', max: '30' }).lowest?.listing.price).toBe(4000);
    expect(amountIn(3040, SGD, SGD)).toBe(30.4);
  });
  it('offers round price limits in every currency', () => {
    expect(priceSteps(SGD)).toEqual([30, 40, 50, 60]);
    expect(priceSteps(MYR)).toEqual([100, 140, 170, 210]);
    expect(priceSteps(PHP)).toEqual([1300, 1700, 2100, 2600]);
    expect(priceSteps(IDR)).toEqual([380000, 500000, 630000, 750000]);
  });
  it('ignores nonsense in the address and writes short ones', () => {
    expect(readFilters({ game: 'chess', max: '41', sort: 'toString', show: '-3' }, games, SGD)).toEqual({ game: undefined, max: undefined, sort: 'price', show: 12 });
    expect(readFilters({ show: '13' }, games, SGD).show).toBe(24);
    expect(browseHref({ game: 'valorant', max: 50, sort: 'price', show: 12 })).toBe('/coaches?game=valorant&max=50');
  });
});
