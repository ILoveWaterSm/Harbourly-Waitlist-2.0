import { allowed, visitorIp } from '@/lib/limits';
import { safeNext } from '@/lib/next';
import { auth } from '@/lib/services/auth';
import { standInsAllowed } from '@/lib/services/standin';
import { keep } from '@/lib/session';
import { MINUTE } from '@/lib/time';

/** Sends the browser to Google. What it needs on return waits in a cookie only this browser has. */
export async function POST(request: Request) {
  const go = (to: string) => new Response(null, { status: 303, headers: { Location: to } });
  const next = safeNext((await request.formData()).get('next'));
  try {
    const ip = await visitorIp(), site = process.env.APP_URL ?? (standInsAllowed() ? '' : null);
    if (site === null) throw new Error('APP_URL is not set');
    if (!(await allowed(['loginIp', ip]))) return go('/login?google=failed');
    const { url, verifier } = await auth(ip).startGoogle(`${site}/auth/callback`);
    await keep('google', { verifier, next }, 10 * MINUTE);
    return go(url);
  } catch (e) { console.error(e); return go('/login?google=failed'); }
}
