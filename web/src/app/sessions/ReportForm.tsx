'use client';
import { useState } from 'react';
import type { FormState } from '@/app/(account)/actions';
import { useForm } from '@/app/(account)/useForm';
import { Button, ButtonLink } from '@/components/Button';
import { CountedField } from '@/components/CountedField';
import { Choice, FieldGroup } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { Evidence } from './Evidence';
import s from './sessions.module.css';

type Action = (state: FormState, form: FormData) => Promise<FormState>;
/** A report or a response: what's wrong (if there's a choice), what happened, and files. */
export function ReportForm({ action, reasons, picked, label, hint, longest, evidence, send, back, backLabel }: {
  action: Action; reasons: { code: string; name: string }[]; picked?: string; label: string; hint: string; longest: number; evidence?: string; send: string; back: string; backLabel: string;
}) {
  const { state, busy, problems, form } = useForm<FormState>(action), [reason, choose] = useState(picked ?? ''), [waiting, wait] = useState(false);
  return (
    <form {...form} className={s.report}>
      {state.error && <Notice warn>{state.error}</Notice>}
      {reasons.length > 1 ? (
        <FieldGroup label="What went wrong?" name="reason" error={problems.reason}>
          <div className={s.options}>{reasons.map((r) => <Choice key={r.code} name="reason" value={r.code} title={r.name} checked={reason === r.code} aria-invalid={!!problems.reason || undefined} onChange={() => choose(r.code)} />)}</div>
        </FieldGroup>
      ) : reasons[0] && <input type="hidden" name="reason" value={reasons[0].code} />}
      <CountedField label={label} name="text" max={longest} rows={6} hint={hint} error={problems.text} />
      <Evidence hint={evidence} waiting={wait} />
      <div className={s.buttons}>
        <Button type="submit" busy={busy} disabled={waiting}>{busy ? 'Sending…' : waiting ? 'Adding your files…' : send}</Button>
        <ButtonLink look="secondary" href={back}>{backLabel}</ButtonLink>
      </div>
    </form>
  );
}
