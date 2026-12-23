import { cookies } from 'next/headers';
import { standInsAllowed } from '@/lib/services/standin';
import { drop, endSession } from '@/lib/session';

/** Only by POST, from the Sign out button. Session cookies aren't sent when another site posts here. */
export async function POST() {
  await endSession();
  await drop('pending');
  if (standInsAllowed()) (await cookies()).delete('test-login');
  return new Response(null, { status: 303, headers: { Location: '/login' } });
}
