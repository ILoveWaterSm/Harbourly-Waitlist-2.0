import { openDoor, standInFiles } from '@/lib/services/files.standin';
import { db } from '@/lib/db';

type Context = RouteContext<'/test-files/[...path]'>;
const NONE = () => new Response(null, { status: 404 });
/** Stands in for Supabase Storage's own addresses. Not there on the live site. */
export async function PUT(request: Request, { params }: Context) {
  const path = (await params).path.join('/');
  if (!openDoor('put', path, new URL(request.url).searchParams)) return NONE();
  await standInFiles().write(path, Buffer.from(await request.arrayBuffer()), request.headers.get('content-type') ?? 'application/octet-stream');
  return Response.json({ Key: path });
}
export async function GET(request: Request, { params }: Context) {
  const path = (await params).path.join('/'), q = new URL(request.url).searchParams;
  if (!openDoor('get', path, q)) return NONE();
  const [f] = await db()<{ mime: string; body: Buffer }[]>`select mime, body from standin.files where path = ${path}`;
  return f ? new Response(new Uint8Array(f.body), { headers: { 'Content-Type': f.mime, ...(q.get('as') && { 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(q.get('as')!)}` }) } }) : NONE();
}
