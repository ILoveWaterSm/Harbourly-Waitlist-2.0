import { createHash, timingSafeEqual } from 'node:crypto';
import { runJobs } from '@/lib/jobs';
import { standInsAllowed } from '@/lib/services/standin';

export const maxDuration = 60;
const digest = (s: string) => createHash('sha256').update(s).digest();

/** Called every minute by the database (supabase/live/timed-job.sql). In tests it needs no secret. */
export async function POST(request: Request) {
  const secret = process.env.JOBS_SECRET;
  if (!secret && !standInsAllowed()) { console.error('JOBS_SECRET is not set, so the timed job cannot run'); return new Response(null, { status: 500 }); }
  if (secret && !timingSafeEqual(digest(request.headers.get('authorization') ?? ''), digest(`Bearer ${secret}`))) return new Response(null, { status: 401 });
  const failed = await runJobs();
  return Response.json({ failed }, { status: failed.length ? 500 : 200 });
}
