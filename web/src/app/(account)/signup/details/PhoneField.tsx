'use client';
import { useState, useTransition } from 'react';
import { Button, TextButton } from '@/components/Button';
import { CodeInput } from '@/components/CodeInput';
import { control, Field, FieldGroup } from '@/components/Field';
import { Icon } from '@/components/Icon';
import { showPhone } from '@/lib/people';
import { Resend } from '../../Resend';
import { checkCode, sendCode } from './actions';
import s from './details.module.css';

const HINT = 'We’ll text you a code to check it’s yours. It’s never shown to other people.';

/** The number, the code and the result all sit in one place in the form. */
type Steps = { send: typeof sendCode; check: typeof checkCode };
const SIGN_UP: Steps = { send: sendCode, check: checkCode };
/** `steps` is for someone who already has an account and is changing their number. */
export function PhoneField({ country, dialCode, dialCodes, proven, wait, problem, label = 'Phone number', steps = SIGN_UP }: { country: string; dialCode?: string; dialCodes: string[]; proven: string | null; wait: number; problem?: string; label?: string; steps?: Steps }) {
  const [stage, setStage] = useState<'number' | 'code' | 'done'>(proven ? 'done' : 'number');
  const [phone, setPhone] = useState(proven ?? ''), [typed, setTyped] = useState('');
  const [error, setError] = useState<string>(), [busy, start] = useTransition(), [tries, setTries] = useState(0);
  const shown = showPhone(phone, dialCodes);

  const send = async () => {
    const r = await steps.send(country, typed);
    if (r.phone) { setPhone(r.phone); setStage('code'); }
    return r.error;
  };
  const check = (code: string) => { if (!busy) start(async () => {
    const r = await steps.check(code);
    setError(r.error); if (r.right) setStage('done'); else setTries((n) => n + 1);
  }); };
  const change = () => { setStage('number'); setError(undefined); };

  if (stage === 'done') return (
    <FieldGroup label={label} name="phone">
      <p className={s.done} role="status"><Icon name="check" size={18} />{shown} is verified <TextButton quiet onClick={change}>Change</TextButton></p>
    </FieldGroup>
  );
  if (stage === 'code') return (
    <div>
      <FieldGroup label={`Enter the code we sent to ${shown}`} name="phone" error={error ?? problem}>
        <CodeInput key={tries} id="code" onCode={check} invalid={!!error} describedBy={error && 'phone-error'} />
      </FieldGroup>
      <div className={s.meta}>
        {busy ? <p role="status">Checking the code…</p> : <Resend key={phone} wait={wait} label="Send another code" action={send} />}
        <TextButton quiet onClick={change}>Change number</TextButton>
      </div>
    </div>
  );
  const submit = () => start(async () => { const e = await send(); setError(e); });
  return (
    <Field label={label} name="phone" hint={HINT} error={error ?? problem}>
      <div className={s.phone}>
        {dialCode && !typed.trim().startsWith('+') && <span className={s.dial}>{dialCode}</span>}
        <input id="phone" className={control} type="tel" autoComplete="tel" value={typed} onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }}
          aria-invalid={!!(error ?? problem) || undefined} aria-describedby={`${error ?? problem ? 'phone-error ' : ''}phone-hint`} />
        <Button look="secondary" busy={busy} onClick={submit}>{busy ? 'Sending…' : 'Send code'}</Button>
      </div>
    </Field>
  );
}
