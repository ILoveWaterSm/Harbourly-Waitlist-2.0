/** Money rules from design/DECISIONS.md ("Fees", "Cancellation"). Amounts are whole minor units. */

export const PLATFORM_FEE = 0.06;
export const COMMISSION = 0.12;

export type Currency = { code: string; symbol: string; minorDigits: number; displayStep: number; perSgd: number };

/** Rounds half up. The small nudge keeps e.g. 1.5 from landing on 1.4999999. */
const round = (n: number) => Math.floor(n + 0.5 + 1e-9);

/** What the gamer pays. */
export function charge(price: number) {
  const fee = round(price * PLATFORM_FEE);
  return { price, fee, total: price + fee };
}

/** 6% */
export const percent = (rate: number) => `${Math.round(rate * 1000) / 10}%`;

/** What the coach receives from an amount of their price. `rate` is the one fixed on the booking. */
export function payout(price: number, rate: number = COMMISSION) {
  const commission = round(price * rate);
  return { price, commission, payout: price - commission };
}

/** Where the money goes when a booking finishes. */
export type Settlement = { gamerRefund: number; coachPayout: number };

export const settle = {
  /** Confirmed, auto-confirmed, or a problem decided for the coach. */
  paid: (price: number, rate?: number): Settlement => ({ gamerRefund: 0, coachPayout: payout(price, rate).payout }),
  /** Cancelled in time, cancelled by the coach, or a problem decided for the gamer. */
  refunded: (price: number, fee: number): Settlement => ({ gamerRefund: price + fee, coachPayout: 0 }),
  /** Gamer cancels in the last hour or doesn't show up: the price is halved, the platform fee kept. */
  split: (price: number, rate?: number): Settlement => {
    const gamerRefund = Math.floor(price / 2);
    return { gamerRefund, coachPayout: payout(price - gamerRefund, rate).payout };
  },
};

/** An exact amount: S$47.70 */
export function formatExact(minor: number, c: Currency) {
  const n = (minor / 10 ** c.minorDigits).toLocaleString('en-SG', { minimumFractionDigits: c.minorDigits, maximumFractionDigits: c.minorDigits });
  return join(c, n);
}

/** A coach's price for someone who may use another currency: S$45, or ≈ S$43 when converted. */
export function formatPrice(minor: number, from: Currency, to: Currency) {
  if (from.code === to.code) {
    const whole = minor / 10 ** from.minorDigits;
    return { text: Number.isInteger(whole) ? join(from, whole.toLocaleString('en-SG')) : formatExact(minor, from), approx: false };
  }
  return { text: join(to, convert(minor, from, to).toLocaleString('en-SG')), approx: true };
}

/** Converted amount in whole units of `to`, rounded to a step that suits the currency. */
export function convert(minor: number, from: Currency, to: Currency) {
  const units = (minor / 10 ** from.minorDigits / from.perSgd) * to.perSgd;
  return Math.round(units / to.displayStep) * to.displayStep;
}

// "RM 150" takes a space; signs such as S$ and ₱ don't.
const join = (c: Currency, n: string) => (/[A-Za-z]$/.test(c.symbol) ? `${c.symbol} ${n}` : c.symbol + n);

/** A price as a number in the viewer's currency, exactly as compared by filters. */
export const amountIn = (minor: number, from: Currency, to: Currency) =>
  from.code === to.code ? minor / 10 ** from.minorDigits : convert(minor, from, to);

/** "Max price" choices: S$30 to S$60, at round numbers in other currencies. */
export function priceSteps(c: Currency) {
  return [30, 40, 50, 60].map((sgd) => {
    const n = sgd * c.perSgd, step = n < 100 ? 5 : 10 ** (Math.floor(Math.log10(n)) - 1);
    return Math.round(n / step) * step;
  });
}
export const formatWhole = (units: number, c: Currency) => join(c, units.toLocaleString('en-SG'));
