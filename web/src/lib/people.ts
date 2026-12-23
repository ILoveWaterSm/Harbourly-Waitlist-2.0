import { dayKey, MIN_AGE } from './time';

/** The rules for what people type about themselves. Used on the server for every form; pages only repeat the hints. */

export function readEmail(value: unknown): string | null {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email.length <= 254 && /^[^\s@<>"(),;:\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email) ? email : null;
}

export const PASSWORD_HINT = 'At least 10 characters. A few unrelated words work well.';
const COMMON = /^(password|passw0rd|qwertyuiop|qwerty|iloveyou|letmein|welcome|admin|harbourly|1234567890|0123456789|0987654321|1q2w3e4r5t|abcdefghij)[0-9!@#$.]*$/i;
export function passwordProblem(password: unknown, email = ''): string | null {
  if (typeof password !== 'string' || !password) return 'Enter a password.';
  if (password.length < 10) return 'That’s too short. Use at least 10 characters.';
  if (new TextEncoder().encode(password).length > 72) return 'That’s too long. Use 72 characters or fewer.';
  const low = password.toLowerCase(), name = email.split('@')[0]!;
  if (COMMON.test(password) || new Set(low).size < 5 || low === email || (name.length > 3 && low.replace(/[^a-z]+$/, '') === name))
    return 'That password is easy to guess. Try a few unrelated words.';
  return null;
}

/** "+65 9123 4567", or a local number for the country chosen, as +6591234567. Null if it can't be a phone number. */
export function readPhone(value: unknown, dialCode: string): string | null {
  if (typeof value !== 'string' || !/^\+?[\d\s().-]{5,25}$/.test(value.trim())) return null;
  const digits = value.replace(/\D/g, '');
  const full = value.trim().startsWith('+') ? digits : dialCode.slice(1) + digits.replace(/^0/, '');
  return /^[1-9]\d{7,14}$/.test(full) ? '+' + full : null;
}
/** +65 9123 4567 */
export function showPhone(phone: string, dialCodes: string[]) {
  const dial = dialCodes.find((d) => phone.startsWith(d));
  return dial ? `${dial} ${phone.slice(dial.length).replace(/(\d{4})(?=\d)/g, '$1 ')}` : phone;
}

/** As it reads after "in". */
export const inCountry = (name: string) => (name === 'Philippines' ? 'the Philippines' : name);

export const USERNAME_HINT = '3 to 20 letters, numbers, dots or underscores. Shown on your reviews and to coaches you book.';
const RESERVED = /^(harbourly|admin|administrator|support|help|staff|team|moderator|mod|official|system|root|security|payments)([._]?(harbourly|team|support|staff|official))?$/;
export function readUsername(value: unknown): { username: string } | { problem: string } {
  const username = typeof value === 'string' ? value.trim().replace(/^@/, '').toLowerCase() : '';
  if (!username) return { problem: 'Choose a username.' };
  if (!/^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$/.test(username)) return { problem: 'Use 3 to 20 letters, numbers, dots or underscores, starting and ending with a letter or number.' };
  if (RESERVED.test(username)) return { problem: 'That username is kept for the Harbourly team. Try another.' };
  return { username };
}

export function readName(value: unknown): string | null {
  const name = typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
  return name && name.length <= 50 && /\p{L}/u.test(name) && !/[\p{Cc}\p{Cf}<>@/\\]/u.test(name) ? name : null;
}

/** YYYY-MM-DD, or null if there is no such day in the last 120 years. */
export function readBirthday(day: unknown, month: unknown, year: unknown, now = new Date()): string | null {
  const [d, m, y] = [day, month, year].map((v) => (typeof v === 'string' && /^\d{1,4}$/.test(v.trim()) ? +v : NaN)) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return y >= now.getUTCFullYear() - 120 && date <= now ? date.toISOString().slice(0, 10) : null;
}
/** 18 or over today, where they live. Someone born on 29 February turns 18 on 1 March. */
export const isAdult = (birthday: string, zone: string, now = new Date()) =>
  `${+birthday.slice(0, 4) + MIN_AGE}${birthday.slice(4)}` <= dayKey(now, zone);
