import { visitorIp } from '@/lib/limits';
import { safeNext, withNext } from '@/lib/next';
import { auth } from '@/lib/services/auth';
import { drop, kept, startSession } from '@/lib/session';
import { nextStep } from '@/lib/viewer';

/** Back from Google. Works only in the browser that set off, because it needs the secret kept there. */
export async function GET(request: Request) {
  const go = (to: string) => new Response(null, { status: 303, headers: { Location: to } });
  const code = new URL(request.url).searchParams.get('code'), trip = await kept('google'), next = safeNext(trip?.next);
  await drop('google');
  try {
    const user = code && typeof trip?.verifier === 'string' ? await auth(await visitorIp()).finishGoogle(code, trip.verifier) : null;
    if (user) {
      await startSession(user.id);
      return go(await nextStep(user.id, next));
    }
  } catch (e) { console.error(e); }
  return go(withNext('/login?google=failed', next));
}
