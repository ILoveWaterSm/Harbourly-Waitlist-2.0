import { db } from '@/lib/db';
import { standInsAllowed } from '@/lib/services/standin';

/** Stands in for the public images bucket. Not there on the live site. */
export async function GET(_: Request, { params }: RouteContext<'/test-images/[...path]'>) {
  const path = 'images/' + (await params).path.join('/');
  const [f] = standInsAllowed() ? await db()<{ mime: string; body: Buffer }[]>`select mime, body from standin.files where path = ${path}` : [];
  return f ? new Response(new Uint8Array(f.body), { headers: { 'Content-Type': f.mime, 'Cache-Control': 'public, max-age=3600' } }) : new Response(null, { status: 404 });
}
