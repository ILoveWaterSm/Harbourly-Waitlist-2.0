import type { Metadata } from 'next';
import { ButtonLink } from '@/components/Button';
import { Blank } from '@/components/Notice';
import { Shell } from '@/components/Shell';
import { requireViewer } from '@/lib/viewer';

export const metadata: Metadata = { title: 'Become a coach' };
/** Placeholder. Stage 8 builds the application. */
export default async function Apply() {
  const viewer = await requireViewer('/coach/apply');
  return (
    <Shell viewer={viewer}>
      <h1>Become a coach</h1>
      <Blank mascot title="Applications aren’t open yet" action={<ButtonLink href="/coaches">Browse coaches</ButtonLink>}>Your account is ready. You can apply here once we open.</Blank>
    </Shell>
  );
}
