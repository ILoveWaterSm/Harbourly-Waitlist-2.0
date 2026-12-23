'use client';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { Button } from './Button';

/** Loads the page again from the server without losing its address, so filters stay. */
export function Retry() {
  const router = useRouter(), [busy, start] = useTransition();
  return <Button look="secondary" busy={busy} onClick={() => start(() => router.refresh())}>Try again</Button>;
}
