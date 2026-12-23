import { allowed } from '@/lib/limits';
import { finishUpload, openFile } from '@/lib/uploads';
import { getViewer } from '@/lib/viewer';

type Context = RouteContext<'/api/uploads/[id]'>;
/** The file has arrived: check it. Answers with what's wrong with it, if anything. */
export async function POST(request: Request, { params }: Context) {
  const from = request.headers.get('sec-fetch-site'), viewer = await getViewer();
  if (from && from !== 'same-origin') return Response.json({}, { status: 403 });
  if (!viewer || viewer.stop) return Response.json({}, { status: 401 });
  if (!await allowed(['check', viewer.id])) return Response.json({ problem: 'That’s a lot of files in a short time. Try again in an hour.' }, { status: 429 });
  return Response.json({ problem: await finishUpload(viewer.id, (await params).id) });
}
/** Opens a file, for the two people of the report it's part of, or the coach whose rank it proves. */
export async function GET(_: Request, { params }: Context) {
  const viewer = await getViewer(), url = viewer && !viewer.stop ? await openFile(viewer.id, (await params).id) : null;
  return new Response(null, url ? { status: 302, headers: { Location: url, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } } : { status: 404 });
}
