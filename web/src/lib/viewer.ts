import 'server-only';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { readAs } from './db';
import { withNext } from './next';
import { standInsAllowed } from './services/standin';
import { readSession } from './session';
import { TERMS_VERSION } from './terms';

export type Viewer = {
  id: string; username: string; avatar: string | null; country: string; zone: string; currency: string;
  phoneVerified: boolean; coach: boolean;
  /** The page they must deal with before using their account, if any. */
  stop: '/terms/accept' | '/suspended' | '/closing' | null;
};

/** Who is looking at a public page, or null when signed out or not set up yet. Anything that needs an account uses requireViewer. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const id = await signedInId();
  if (!id) return null;
  const [row] = await readAs(id, (tx) => tx<Viewer[]>`
    select a.id, a.username, a.avatar_path as avatar, a.country, a.time_zone as zone, a.currency,
           a.phone_verified_at is not null as "phoneVerified", exists (select from coaches c where c.id = a.id) as coach,
           case when a.suspended_at is not null then '/suspended' when a.deletion_requested_at is not null then '/closing' when a.terms_version <> ${TERMS_VERSION} then '/terms/accept' end as stop
    from accounts a where a.id = ${id}`);
  return row ?? null;
});

/** The page someone logged in goes to: finish setting up, accept new terms, back to where they were, or the dashboard. */
export async function nextStep(userId: string, next: string | null) {
  const [row] = await readAs(userId, (tx) => tx<{ stop: string | null }[]>`
    select case when suspended_at is not null then '/suspended' when deletion_requested_at is not null then '/closing' when terms_version <> ${TERMS_VERSION} then '/terms/accept' end as stop
    from accounts where id = ${userId}`);
  return row && !row.stop ? next ?? '/dashboard' : withNext(row?.stop ?? '/signup/details', next);
}

/**
 * The guard for every page and server action that needs an account: `const viewer = await requireViewer('/sessions')`.
 * Anyone not logged in, not set up, suspended, waiting to be deleted, or behind on the terms is sent to that step, and comes back to `path` after.
 */
export async function requireViewer(path: string): Promise<Viewer> {
  const id = await signedInId();
  if (!id) redirect(withNext('/login', path));
  const viewer = await getViewer();
  if (!viewer || viewer.stop) redirect(await nextStep(id, path));
  return viewer;
}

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

/** Lets the click-throughs see loading and error states: a cookie makes the next read slow, or fail. Does nothing on the live site. */
export async function rehearse() {
  if (!standInsAllowed()) return;
  const state = (await cookies()).get('test-state')?.value;
  if (state === 'slow') await new Promise((r) => setTimeout(r, 1200));
  if (state === 'down') throw new Error('Pretend the database is down');
}

/** The time, for the live session. The click-throughs can move it with a cookie, so nobody waits an hour. Does nothing on the live site. */
export async function clock() {
  const skip = standInsAllowed() ? Number((await cookies()).get('test-clock')?.value) || 0 : 0;
  return new Date(Date.now() + skip);
}

/**
 * The id logged in here, even if the account isn't set up yet. The click-throughs may name someone with a
 * test-login cookie instead of going through the login page; that does nothing on the live site.
 */
export async function signedInId() {
  const { userId } = await readSession();
  if (userId || !standInsAllowed()) return userId;
  const id = (await cookies()).get('test-login')?.value;
  return id && /^[0-9a-f-]{36}$/.test(id) ? id : null;
}
