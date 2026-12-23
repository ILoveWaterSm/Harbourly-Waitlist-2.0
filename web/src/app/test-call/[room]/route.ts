import { pretendBeat, type Beat } from '@/lib/services/calls.standin';
import { standInsAllowed } from '@/lib/services/standin';
import { clock } from '@/lib/viewer';

/** Stands in for LiveKit's server: browsers in a call report here several times a second. Not there on the live site. */
export async function POST(request: Request, { params }: RouteContext<'/test-call/[room]'>) {
  if (!standInsAllowed()) return new Response(null, { status: 404 });
  const done = await pretendBeat((await params).room, await request.json() as Beat, await clock());
  if (!done) return new Response(null, { status: 401 });
  for (const m of done.messages) await fetch(`http://${request.headers.get('host')}/api/calls/test`, { method: 'POST', ...m });
  return Response.json(done.answer);
}
