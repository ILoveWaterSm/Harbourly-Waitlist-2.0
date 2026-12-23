/** Time limits from design/DECISIONS.md, and times shown in a person's own zone. */

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const LIMITS = {
  hold: 30 * MINUTE,
  holdEndsSoon: 5 * MINUTE,
  earliestBooking: 2 * HOUR,
  latestBooking: 28 * DAY,
  fullRefundUntil: HOUR,
  rescheduleUntil: DAY,
  rescheduleReply: 48 * HOUR,
  rescheduleReplyBeforeStart: 12 * HOUR,
  joinOpens: 10 * MINUTE,
  noShowAfter: 15 * MINUTE,
  endReminders: [10 * MINUTE, 5 * MINUTE, MINUTE],
  autoRelease: 72 * HOUR,
  respond: 48 * HOUR,
  noShowRespond: DAY,
  review: 30 * DAY,
  paymentProblem: 30 * DAY,
  resolvedStays: 7 * DAY,   // how long a settled problem stays on the dashboard
  reapply: 14 * DAY,        // after a third rejection; team.reject_coach counts the same
  nudge: 3 * DAY,           // after approval, if they still haven't finished
  reminders: [DAY, HOUR],
  confirmReminder: DAY,
  session: 30 * DAY,        // without a visit
  verifyLink: DAY,
  resetLink: HOUR,
  linkResend: MINUTE,
  codeResend: 30_000,
  phoneCheck: DAY,          // how long a proven number waits for the rest of the form
} as const;

export const MIN_AGE = 18;

const at = (d: Date, ms: number) => new Date(d.getTime() + ms);

export const endOf = (start: Date) => at(start, HOUR);
export const holdUntil = (now: Date) => at(now, LIMITS.hold);
export const releaseAt = (ended: Date) => at(ended, LIMITS.autoRelease);
export const joinOpensAt = (start: Date) => at(start, -LIMITS.joinOpens);
/** The reminder to show inside the call, each for a minute: 10, 5, 1, or null. */
export const endReminder = (now: Date, start: Date) => {
  const left = endOf(start).getTime() - now.getTime(), due = LIMITS.endReminders.find((r) => left <= r && left > r - MINUTE);
  return due ? due / MINUTE : null;
};
export const noShowFrom = (start: Date) => at(start, LIMITS.noShowAfter);

export const canBook = (now: Date, start: Date) =>
  start >= at(now, LIMITS.earliestBooking) && start <= at(now, LIMITS.latestBooking);
/** Times offered in a reschedule. The coach could still be booked then, and it isn't too close to agree on. */
export const canOffer = (now: Date, at_: Date) => at_ >= at(now, LIMITS.rescheduleUntil) && at_ <= at(now, LIMITS.latestBooking);
export const canReschedule = (now: Date, start: Date) => start >= at(now, LIMITS.rescheduleUntil);
export const canJoin = (now: Date, start: Date) => now >= joinOpensAt(start) && now < endOf(start);

/** A request lapses after 48 hours, or 12 hours before the session if that comes first. */
export const replyBy = (sent: Date, start: Date) =>
  new Date(Math.min(at(sent, LIMITS.rescheduleReply).getTime(), at(start, -LIMITS.rescheduleReplyBeforeStart).getTime()));

/** What cancelling right now does. Null once the session has started. */
export function cancelResult(now: Date, start: Date, by: 'gamer' | 'coach', afterDecliningCoachRequest = false) {
  if (now >= start) return null;
  if (by === 'coach' || afterDecliningCoachRequest) return 'refunded' as const;
  return at(now, LIMITS.fullRefundUntil) <= start ? ('refunded' as const) : ('split' as const);
}

// Zones --------------------------------------------------------------------

const cache = new Map<string, Intl.DateTimeFormat>();
function parts(d: Date, zone: string) {
  let f = cache.get(zone);
  if (!f) cache.set(zone, (f = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })));
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { weekday: p.weekday!, year: +p.year!, month: +p.month!, day: +p.day!, hour: +p.hour!, minute: +p.minute! };
}

/** How far a zone is ahead of UTC, in ms. */
export function offset(zone: string, d: Date) {
  const p = parts(d, zone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(d.getTime() / MINUTE) * MINUTE;
}

const ZONES: Record<string, string> = {
  'Asia/Singapore': 'SGT', 'Asia/Kuala_Lumpur': 'MYT', 'Asia/Manila': 'PHT', 'Asia/Jakarta': 'WIB', 'Asia/Makassar': 'WITA', 'Asia/Jayapura': 'WIT',
  'Asia/Bangkok': 'ICT', 'Asia/Ho_Chi_Minh': 'ICT', 'Asia/Brunei': 'BNT', 'Asia/Phnom_Penh': 'ICT', 'Asia/Vientiane': 'ICT', 'Asia/Yangon': 'MMT',
};
export function zoneName(zone: string) {
  if (ZONES[zone]) return ZONES[zone];
  const min = offset(zone, new Date()) / MINUTE, abs = Math.abs(min);
  return `UTC${min < 0 ? '−' : '+'}${Math.floor(abs / 60)}${abs % 60 ? ':' + String(abs % 60).padStart(2, '0') : ''}`;
}

/** "same time as you", "1 hour behind you" */
export function zoneDifference(theirs: string, yours: string, now = new Date()) {
  const min = (offset(theirs, now) - offset(yours, now)) / MINUTE;
  if (!min) return 'same time as you';
  const h = Math.abs(min) / 60;
  return `${h} ${h === 1 ? 'hour' : 'hours'} ${min > 0 ? 'ahead of' : 'behind'} you`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n: number) => String(n).padStart(2, '0');

/** Calendar day in a zone, as YYYY-MM-DD. */
export function dayKey(d: Date, zone: string) {
  const p = parts(d, zone);
  return `${p.year}-${two(p.month)}-${two(p.day)}`;
}
/** Wed 7 Oct */
export function formatDay(d: Date, zone: string) {
  const p = parts(d, zone);
  return `${p.weekday} ${p.day} ${MONTHS[p.month - 1]}`;
}
/** Monday, 5 October */
export const formatToday = (d: Date, zone: string) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long' }).format(d).replace(/^(\w+),? /, '$1, ');
export function greeting(d: Date, zone: string) {
  const h = parts(d, zone).hour;
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}
/** Oct 2026 */
export function formatMonth(d: Date, zone: string) {
  const p = parts(d, zone);
  return `${MONTHS[p.month - 1]} ${p.year}`;
}
/** 20:00 */
export function formatClock(d: Date, zone: string) {
  const p = parts(d, zone);
  return `${two(p.hour)}:${two(p.minute)}`;
}
/** Wed 7 Oct, 20:00 SGT */
export const formatTime = (d: Date, zone: string) => `${formatDay(d, zone)}, ${formatClock(d, zone)} ${zoneName(zone)}`;
/** Wed 7 Oct, 20:00–21:00 SGT */
export const formatSession = (start: Date, zone: string) => `${formatDay(start, zone)}, ${formatClock(start, zone)}–${formatClock(endOf(start), zone)} ${zoneName(zone)}`;
/** Today, 20:00 SGT · Tomorrow, 21:00 SGT · Wed 7 Oct, 20:00 SGT */
export function formatWhen(d: Date, zone: string, now = new Date()) {
  const key = dayKey(d, zone);
  const day = key === dayKey(now, zone) ? 'Today' : key === dayKey(at(now, DAY), zone) ? 'Tomorrow' : formatDay(d, zone);
  return `${day}, ${formatClock(d, zone)} ${zoneName(zone)}`;
}
/** 29h 38m, 24m, and whole days from 3 days up */
export function formatLeft(ms: number) {
  if (ms >= 3 * DAY) return `${Math.floor(ms / DAY)} days`;
  const m = Math.max(0, Math.floor(ms / MINUTE));
  return m >= 60 ? `${Math.floor(m / 60)}h ${two(m % 60)}m` : `${m}m`;
}

/** A limit in words: 30 minutes, 1 hour, 72 hours, 30 days */
export function inWords(ms: number) {
  const [n, unit] = ms < HOUR ? [ms / MINUTE, 'minute'] : ms < 7 * DAY ? [ms / HOUR, 'hour'] : [ms / DAY, 'day'];
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

// Free times ---------------------------------------------------------------

export const BOOKING_WEEKS = LIMITS.latestBooking / (7 * DAY);
export type WeeklyHour = { weekday: number; hour: number };
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The hours a coach can still be booked for, soonest first, up to `most`. Weekly hours are in the coach's zone. */
export function freeTimes(weekly: WeeklyHour[], coachZone: string, taken: Iterable<Date>, now = new Date(), most = Infinity): Date[] {
  const open = new Set(weekly.map((w) => w.weekday * 24 + w.hour));
  const gone = new Set([...taken].map((d) => d.getTime()));
  const last = now.getTime() + LIMITS.latestBooking;
  const out: Date[] = [];
  for (let t = Math.ceil((now.getTime() + LIMITS.earliestBooking) / HOUR) * HOUR; t <= last && out.length < most; t += HOUR) {
    if (gone.has(t)) continue;
    const d = new Date(t), p = parts(d, coachZone);
    if (open.has(WEEKDAYS.indexOf(p.weekday) * 24 + p.hour)) out.push(d);
  }
  return out;
}

export type Week = { label: string; days: { label: string; times: { at: string; clock: string }[] }[]; free: number };
/** Free times by day in the viewer's zone, in blocks of seven days from today, as far ahead as anyone can book. */
export function weeksOf(free: Date[], zone: string, now = new Date()): Week[] {
  const byDay = new Map<string, Date[]>(), weeks: Week[] = [];
  for (const t of free) byDay.set(dayKey(t, zone), [...(byDay.get(dayKey(t, zone)) ?? []), t]);
  for (let first = 0; first * DAY <= LIMITS.latestBooking; first += 7) {
    const days = Array.from({ length: 7 }, (_, i) => at(now, (first + i) * DAY)).filter((d) => d.getTime() <= now.getTime() + LIMITS.latestBooking);
    const from = parts(days[0]!, zone), to = parts(days.at(-1)!, zone), month = (p: typeof from) => MONTHS[p.month - 1];
    weeks.push({
      label: days.length === 1 ? `${from.day} ${month(from)}` : from.month === to.month ? `${from.day}–${to.day} ${month(to)}` : `${from.day} ${month(from)}–${to.day} ${month(to)}`,
      days: days.map((d, i) => ({ label: first + i ? formatDay(d, zone) : 'Today', times: (byDay.get(dayKey(d, zone)) ?? []).map((t) => ({ at: t.toISOString(), clock: formatClock(t, zone) })) })),
      free: days.reduce((n, d) => n + (byDay.get(dayKey(d, zone))?.length ?? 0), 0),
    });
  }
  return weeks;
}
