import type { Metadata } from 'next';
import { ButtonLink } from '@/components/Button';
import { Blank } from '@/components/Notice';
import { Shell } from '@/components/Shell';
import { requireViewer } from '@/lib/viewer';

export const metadata: Metadata = { title: 'Dashboard' };
/** Placeholder. Stage 5 builds the gamer dashboard. */
export default async function Dashboard() {
  const viewer = await requireViewer('/dashboard');
  return (
    <Shell viewer={viewer}>
      <h1>Welcome, {viewer.username}</h1>
      <Blank mascot title="No sessions yet" action={<ButtonLink href="/coaches">Browse coaches</ButtonLink>}>When you book a session, it shows here.</Blank>
    </Shell>
  );
}
