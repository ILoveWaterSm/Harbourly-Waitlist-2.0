import { ButtonLink } from '@/components/Button';
import { Blank } from '@/components/Notice';
import { Shell } from '@/components/Shell';
import { getViewer } from '@/lib/viewer';

export default async function CoachNotFound() {
  return (
    <Shell viewer={await getViewer()} action>
      <Blank mascot title="We couldn’t find that coach" action={<ButtonLink href="/coaches">Browse coaches</ButtonLink>}>
        The link may be wrong, or this coach is no longer listed on Harbourly.
      </Blank>
    </Shell>
  );
}
