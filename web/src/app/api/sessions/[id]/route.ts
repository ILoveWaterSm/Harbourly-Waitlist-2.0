import { allowed } from '@/lib/limits';
import { ending, enter, getLive, LONGEST_MESSAGE, say, type Ending } from '@/lib/live';
import { clock, getViewer } from '@/lib/viewer';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const no = (status: number, error?: string) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
const yes = (body: unknown) => Response.json(body, { headers: { 'Cache-Control': 'no-store' } });
type Context = RouteContext<'/api/sessions/[id]'>;
const afterOf = (v: unknown) => (Number.isSafeInteger(Number(v)) ? Math.max(0, Number(v)) : 0);

async function whoAsks() { const viewer = await getViewer(); return viewer && !viewer.stop ? viewer : null; }

/** How the live session stands. The room asks every few seconds, and at once when the other person did something. */
export async function GET(request: Request, { params }: Context) {
  const viewer = await whoAsks();
  if (!viewer) return no(401);
  const live = await getLive(viewer.id, (await params).id, await clock(), afterOf(new URL(request.url).searchParams.get('after')));
  return live ? yes(live) : no(404);
}

/** Everything done in the room: joining the call, chat, and ending. All but joining answer with how it stands now. */
export async function POST(request: Request, { params }: Context) {
  const from = request.headers.get('sec-fetch-site');
  if (from && from !== 'same-origin') return no(403);
  const viewer = await whoAsks(), { id } = await params, now = await clock();
  if (!viewer) return no(401);
  if (!UUID.test(id)) return no(404);
  const b = await request.json().catch(() => null) as { do?: unknown; body?: unknown; key?: unknown; after?: unknown } | null;
  switch (b?.do) {
    case 'join': {
      if (!await allowed(['join', viewer.id])) return no(429);
      const ticket = await enter(viewer.id, viewer.username, id, now);
      return ticket ? yes(ticket) : no(409);
    }
    case 'say': {
      const body = typeof b.body === 'string' ? b.body.replaceAll('\0', '').trim() : '';
      if (!body || [...body].length > LONGEST_MESSAGE || typeof b.key !== 'string' || !UUID.test(b.key)) return no(400);
      if (!await allowed(['chat', viewer.id])) return no(429);
      if (!await say(viewer.id, id, b.key, body, now)) return no(409);
      break;
    }
    case 'ask': case 'withdraw': case 'keep': case 'agree':
      if (!await allowed(['ending', viewer.id])) return no(429);
      await ending(viewer.id, id, b.do as Ending, now);
      break;
    default: return no(400);
  }
  const live = await getLive(viewer.id, id, now, afterOf(b.after));
  return live ? yes(live) : no(404);
}
