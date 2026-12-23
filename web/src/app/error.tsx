'use client';
import { Button } from '@/components/Button';
import { Blank } from '@/components/Notice';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main style={{ maxWidth: 1180, margin: '0 auto', padding: 'var(--space-14) var(--space-5)' }}>
      <Blank mascot title="This page didn’t load" action={<Button onClick={reset}>Try again</Button>}>
        Something went wrong on our side. Try again, and if it keeps happening, come back in a few minutes.
      </Blank>
    </main>
  );
}
