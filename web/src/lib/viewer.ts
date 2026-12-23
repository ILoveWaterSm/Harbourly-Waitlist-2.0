import 'server-only';
import { cookies } from 'next/headers';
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

// Stage 3 puts real sign-in here. Until then only the test switch works, and only where TEST_LOGIN is set.
async function signedInId() {
  const id = (await cookies()).get('test-login')?.value;
  return process.env.TEST_LOGIN === '1' && process.env.VERCEL_ENV !== 'production' && id && /^[0-9a-f-]{36}$/.test(id) ? id : null;
}
