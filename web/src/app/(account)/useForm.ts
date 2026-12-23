'use client';
import { startTransition, useActionState, useEffect, useRef, type FormEvent } from 'react';
import type { FormState } from './actions';

/** Sends a form to a server action, keeps what was typed, and moves to the first problem. Works before the page's script has loaded too. */
export function useForm<S extends FormState>(action: (state: S | FormState, form: FormData) => Promise<S | FormState>) {
  const [state, send, busy] = useActionState<S | FormState, FormData>(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { ref.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]')?.focus(); }, [state]);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (!busy) startTransition(() => send(form));
  };
  return { state, busy, problems: state.fields ?? {}, form: { ref, action: send, onSubmit, noValidate: true } };
}
