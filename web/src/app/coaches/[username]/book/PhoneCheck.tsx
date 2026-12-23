'use client';
import { useState, useTransition } from 'react';
import { Resend } from '@/app/(account)/Resend';
import { Button } from '@/components/Button';
import { CodeInput } from '@/components/CodeInput';
import { FieldGroup } from '@/components/Field';
import { checkPhoneCode, sendPhoneCode } from './actions';
import s from './page.module.css';

/** For someone whose phone isn't verified. Once it is, the page comes back with the next thing to do. */
export function PhoneCheck({ last, wait, why = 'Every booking needs a verified phone.', plain }: { last: string; wait: number; why?: string; plain?: boolean }) {
  const [sent, setSent] = useState(false), [error, setError] = useState<string>(), [tries, setTries] = useState(0), [busy, start] = useTransition();
  const check = (code: string) => { if (!busy) start(async () => { const r = await checkPhoneCode(code); setError(r.error); if (r.error) setTries((n) => n + 1); }); };
  return (
    <div className={plain ? undefined : s.phone}>
      {!plain && <h3>Verify your phone to book</h3>}
      <p className={s.small}>{why} {sent ? 'We’ve texted' : 'We’ll text'} a 6-digit code to the number ending {last}.</p>
      {sent ? <>
        <FieldGroup label="Enter the code" name="code" error={error}><CodeInput key={tries} id="code" onCode={check} invalid={!!error} describedBy={error && 'code-error'} /></FieldGroup>
        {busy ? <p className={s.small} role="status">Checking the code…</p> : <Resend wait={wait} label="Send another code" action={async () => (await sendPhoneCode()).error} />}
      </> : <>
        {error && <p className={s.small} role="alert">{error}</p>}
        <Button block={!plain} busy={busy} onClick={() => start(async () => { const r = await sendPhoneCode(); setError(r.error); if (!r.error) setSent(true); })}>Text me a code</Button>
      </>}
    </div>
  );
}
