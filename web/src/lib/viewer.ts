import 'server-only';
import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import { readAs } from './db';

export type Viewer = {
  id: string; username: string; avatar: string | null; country: string; zone: string; currency: string;
  phoneVerified: boolean; coach: boolean;
};

/** Who is looking at the page, or null when signed out. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const id = await signedInId();
  if (!id) return null;
  const [row] = await readAs(id, (tx) => tx<Viewer[]>`
    select a.id, a.username, a.avatar_path as avatar, a.country, a.time_zone as zone, a.currency,
           a.phone_verified_at is not null as "phoneVerified", exists (select from coaches c where c.id = a.id) as coach
    from accounts a where a.id = ${id}`);
  return row ?? null;
});

/**
 * The currency and time zone to show. Signed in: from the account. Signed out: a guess from where the
 * request came from (Vercel's headers), or Singapore.
 */
export const getLocale = cache(async (): Promise<{ currency: string; zone: string }> => {
  const viewer = await getViewer();
  if (viewer) return viewer;
  const h = await headers(), country = h.get('x-vercel-ip-country') ?? 'SG', zone = h.get('x-vercel-ip-timezone');
  const [row] = await readAs(null, (tx) => tx<{ currency: string; zone: string }[]>`select currency, time_zone as zone from countries where code = ${country}`);
  const home = row ?? { currency: 'SGD', zone: 'Asia/Singapore' };
  try { if (zone) { new Intl.DateTimeFormat('en', { timeZone: zone }); return { ...home, zone }; } } catch { /* not a zone we know */ }
  return home;
});

const testing = () => process.env.TEST_LOGIN === '1' && process.env.VERCEL_ENV !== 'production';

/** Lets the click-throughs see loading and error states: a cookie makes the next read slow, or fail. Does nothing on the live site. */
export async function rehearse() {
  if (!testing()) return;
  const state = (await cookies()).get('test-state')?.value;
  if (state === 'slow') await new Promise((r) => setTimeout(r, 1200));
  if (state === 'down') throw new Error('Pretend the database is down');
}

// Stage 3 puts real sign-in here. Until then only the test switch works, and only where TEST_LOGIN is set.
async function signedInId() {
  const id = (await cookies()).get('test-login')?.value;
  return testing() && id && /^[0-9a-f-]{36}$/.test(id) ? id : null;
}
