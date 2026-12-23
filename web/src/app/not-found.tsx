import type { Metadata } from 'next';
import { ButtonLink } from '@/components/Button';
import { Blank } from '@/components/Notice';
import { Shell } from '@/components/Shell';
import { getViewer } from '@/lib/viewer';

export const metadata: Metadata = { title: 'Page not found' };
export default async function NotFound() {
  return (
    <Shell viewer={await getViewer()}>
      <Blank mascot title="This page doesn’t exist" action={<ButtonLink href="/coaches">Browse coaches</ButtonLink>}>
        The link may be old, or the address may have a typo.
      </Blank>
    </Shell>
  );
}
