import type { Metadata } from 'next';
import { Shell } from '@/components/Shell';
import { readAs } from '@/lib/db';
import { getViewer } from '@/lib/viewer';

export const metadata: Metadata = { title: 'Browse coaches' };

// Stage 2 builds this page. For now it proves the shell and the database work together.
export default async function Coaches() {
  const viewer = await getViewer();
  const [row] = await readAs(viewer?.id ?? null, (tx) => tx<{ n: number }[]>`select count(*)::int as n from public_coaches`);
  return <Shell viewer={viewer}><h1>Browse coaches</h1><p>{row!.n} coaches</p></Shell>;
}
