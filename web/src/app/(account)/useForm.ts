'use client';
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from 'react';
import type { FormState } from './actions';

const PART_OF: Record<string, string> = { day: 'birthday', month: 'birthday', year: 'birthday' };

/** Sends a form to a server action, keeps what was typed, and moves to the first problem. A problem goes once its field changes. Works before the page's script has loaded too. */
export function useForm<S extends FormState>(action: (state: S | FormState, form: FormData) => Promise<S | FormState>) {
  const [state, send, busy] = useActionState<S | FormState, FormData>(action, {});
  const [fixed, setFixed] = useState<{ of: unknown; names: string[] }>({ of: state, names: [] });
  const [touched, setTouched] = useState<unknown>(null), touch = () => setTouched(state);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { ref.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]')?.focus(); }, [state]);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (!busy) startTransition(() => send(form));
  };
  const onChange = (e: FormEvent<HTMLFormElement>) => {
    touch();
    const { name } = e.target as HTMLInputElement, field = PART_OF[name] ?? name;
    if (state.fields?.[field]) setFixed((f) => ({ of: state, names: [...(f.of === state ? f.names : []), field] }));
  };
  const problems = Object.fromEntries(Object.entries(state.fields ?? {}).filter(([name]) => fixed.of !== state || !fixed.names.includes(name)));
  /** `saved` until something changes again. Call `touch` for a change that isn't typing in a field. */
  return { state, busy, problems, touch, saved: !!state.done && !busy && touched !== state, form: { ref, action: send, onSubmit, onChange, noValidate: true } };
}
