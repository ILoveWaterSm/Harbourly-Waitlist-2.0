import { TYPES, type Kind } from '@/lib/evidence';
import { allowed } from '@/lib/limits';
import { startUpload } from '@/lib/uploads';
import { getViewer } from '@/lib/viewer';

/** Someone wants to add a file. Answers with where to put it, or what's wrong with it. */
export async function POST(request: Request) {
  const from = request.headers.get('sec-fetch-site'), viewer = await getViewer();
  if (from && from !== 'same-origin') return Response.json({}, { status: 403 });
  if (!viewer || viewer.stop) return Response.json({}, { status: 401 });
  const b = await request.json().catch(() => null) as { name?: unknown; type?: unknown; bytes?: unknown; kind?: unknown; game?: unknown; replaces?: unknown } | null;
  if (typeof b?.name !== 'string' || typeof b.type !== 'string' || !Number.isSafeInteger(b.bytes) || typeof b.kind !== 'string' || !Object.hasOwn(TYPES, b.kind)) return Response.json({}, { status: 400 });
  if (!await allowed(['upload', viewer.id])) return Response.json({ problem: 'That’s a lot of files in a short time. Try again in an hour.' }, { status: 429 });
  const name = b.name.replace(/[\p{Cc}\p{Cf}/\\]/gu, '').trim().slice(-120) || 'file';
  return Response.json(await startUpload(viewer.id, { kind: b.kind as Kind, name, type: b.type, bytes: b.bytes as number, game: typeof b.game === 'string' ? b.game : undefined, replaces: typeof b.replaces === 'string' ? b.replaces : undefined }));
}
