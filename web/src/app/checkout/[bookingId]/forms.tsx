'use client';
import { useActionState, useEffect } from 'react';
import { Button, TextButton } from '@/components/Button';
import { Notice } from '@/components/Notice';
import { chooseAnother, pay } from './actions';

export function PayButton({ id }: { id: string }) {
  const [state, go, busy] = useActionState(pay.bind(null, id), {});
  // Pressing Back on the provider's page can bring this one back as it was left, still busy.
  useEffect(() => {
    const back = (e: PageTransitionEvent) => { if (e.persisted) location.reload(); };
    addEventListener('pageshow', back);
    return () => removeEventListener('pageshow', back);
  }, []);
  return <form action={go}>{state.error && <Notice warn>{state.error}</Notice>}<Button type="submit" block busy={busy}>{busy ? 'Opening the payment page…' : 'Continue to payment'}</Button></form>;
}
export function ChooseAnother({ id }: { id: string }) {
  const [state, go, busy] = useActionState(chooseAnother.bind(null, id), {});
  return <form action={go}>{state.error && <Notice warn>{state.error}</Notice>}<TextButton type="submit" quiet disabled={busy}>{busy ? 'Releasing your time…' : 'Choose another time'}</TextButton></form>;
}
