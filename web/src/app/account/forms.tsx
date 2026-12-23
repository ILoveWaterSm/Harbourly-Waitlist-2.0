'use client';
import { useState, useTransition } from 'react';
import { PhoneField } from '@/app/(account)/signup/details/PhoneField';
import { useForm } from '@/app/(account)/useForm';
import { Button, TextLink } from '@/components/Button';
import { PasswordField, SelectField, TextField } from '@/components/Field';
import { Notice } from '@/components/Notice';
import type { Place } from '@/lib/account';
import { PASSWORD_HINT } from '@/lib/people';
import s from './account.module.css';
import { changeHome, changeNames, checkNewPhone, confirmEmail, deleteAccount, keepMine, mailPasswordLink, newEmail, newPassword, textNewPhone } from './actions';

const Back = () => <TextLink quiet href="/account">Cancel</TextLink>;
const Current = ({ error }: { error?: string }) => <PasswordField label="Current password" name="current" autoComplete="current-password" error={error} />;

export function NamesForm({ first, last, username, coach }: { first: string; last: string; username: string; coach: boolean }) {
  const { state, busy, problems, saved, form } = useForm(changeNames);
  return (
    <form {...form} className={s.part}>
      {state.error && <Notice warn>{state.error}</Notice>}
      <div className={s.pair}>
        <TextField label="First name" name="first" autoComplete="given-name" maxLength={50} defaultValue={first} error={problems.first} />
        <TextField label="Last name" name="last" autoComplete="family-name" maxLength={50} defaultValue={last} error={problems.last} />
      </div>
      <TextField label="Username" name="username" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={21} defaultValue={username} error={problems.username}
        hint={coach ? 'Shown on your reviews and in the address of your coach profile, so links you’ve shared stop working if you change it. Your real name is never shown.' : 'Shown on your reviews and to coaches you book. Your real name is never shown.'} />
      <div className={s.buttons}><Button type="submit" busy={busy}>{busy ? 'Saving…' : 'Save changes'}</Button><p role="status" className={s.saved}>{saved && 'Saved'}</p></div>
    </form>
  );
}

export function EmailForm() {
  const { state, busy, problems, form } = useForm(newEmail), [email, setEmail] = useState('');
  if (state.done) return (
    <div className={s.form} role="status">
      <h2>Check your new inbox</h2>
      <p className={s.text}>We’ve sent a link to <b>{email}</b>. Open it while you’re logged in, within 24 hours. Until then, your account keeps the email it has.</p>
      <p><TextLink href="/account">Back to Account settings</TextLink></p>
    </div>
  );
  return (
    <form {...form} className={s.form}>
      {state.error && <Notice warn>{state.error}</Notice>}
      <TextField label="New email" name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} hint="We’ll send a link there to check it’s yours." error={problems.email} onChange={(e) => setEmail(e.target.value.trim())} />
      <Current error={problems.current} />
      <div className={s.buttons}><Button type="submit" busy={busy}>{busy ? 'Sending…' : 'Send the link'}</Button><Back /></div>
    </form>
  );
}
export function ConfirmEmailForm({ token }: { token: string }) {
  const { state, busy, form } = useForm(confirmEmail);
  return (
    <form {...form} className={s.form}>
      <input type="hidden" name="token" value={token} />
      {state.error && <Notice warn>{state.error}</Notice>}
      <div className={s.buttons}><Button type="submit" busy={busy}>{busy ? 'Changing…' : 'Use this email'}</Button><Back /></div>
    </form>
  );
}

export function PasswordForm() {
  const { state, busy, problems, form } = useForm(newPassword);
  return (
    <form {...form} className={s.form}>
      {state.error && <Notice warn>{state.error}</Notice>}
      <Current error={problems.current} />
      <PasswordField label="New password" name="password" autoComplete="new-password" hint={PASSWORD_HINT} error={problems.password} />
      <div className={s.buttons}><Button type="submit" busy={busy}>{busy ? 'Saving…' : 'Change password'}</Button><Back /></div>
    </form>
  );
}
/** For someone who logs in with Google and has no password yet. */
export function PasswordLink({ email }: { email: string }) {
  const { state, busy, form } = useForm(mailPasswordLink);
  if (state.done) return <div className={s.form} role="status"><p className={s.text}>We’ve sent a link to <b>{email}</b>. Open it within 1 hour to choose a password. You’ll be logged out, and can log in with either after that.</p></div>;
  return <form {...form} className={s.form}>{state.error && <Notice warn>{state.error}</Notice>}<div className={s.buttons}><Button type="submit" busy={busy}>{busy ? 'Sending…' : 'Email me a link'}</Button><Back /></div></form>;
}

export function PhoneForm({ place, dialCodes, wait }: { place: { code: string; dialCode: string }; dialCodes: string[]; wait: number }) {
  return <div className={s.form}><PhoneField label="New phone number" country={place.code} dialCode={place.dialCode} dialCodes={dialCodes} proven={null} wait={wait} steps={{ send: textNewPhone, check: checkNewPhone }} /><p><Back /></p></div>;
}

export type ZoneGroup = { region: string; zones: { name: string; label: string }[] };
/** Choosing another country brings its time zone and currency along; both can still be changed. */
export function HomeForm({ now, places, currencies, zones, coach, fixed }: { now: { country: string; zone: string; currency: string }; places: Place[]; currencies: { code: string; symbol: string }[]; zones: ZoneGroup[]; coach: boolean; fixed: boolean }) {
  const { state, busy, problems, form } = useForm(changeHome), [zone, setZone] = useState(now.zone), [currency, setCurrency] = useState(now.currency);
  const move = (code: string) => { const p = places.find((x) => x.code === code); if (p) { setZone(p.zone); setCurrency(p.currency); } };
  return (
    <form {...form} className={s.form}>
      {state.error && <Notice warn>{state.error}</Notice>}
      {!fixed && <SelectField label="Country you live in" name="country" autoComplete="country" defaultValue={now.country} onChange={(e) => move(e.target.value)} error={problems.country}>{places.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</SelectField>}
      <SelectField label="Time zone" name="zone" value={zone} onChange={(e) => setZone(e.target.value)} error={problems.zone}
        hint={coach ? 'Every time on Harbourly shows in this zone. Your weekly coaching hours keep the same clock times in the new zone. Sessions that are already booked don’t move.' : 'Every time on Harbourly shows in this zone. Sessions that are already booked don’t move.'}>
        {zones.map((g) => <optgroup key={g.region} label={g.region}>{g.zones.map((z) => <option key={z.name} value={z.name}>{z.label}</option>)}</optgroup>)}
      </SelectField>
      {!coach && !fixed && <SelectField label="Currency" name="currency" value={currency} onChange={(e) => setCurrency(e.target.value)} hint="What prices are shown in. You pay in the coach’s own currency." error={problems.currency}>{currencies.map((c) => <option key={c.code} value={c.code}>{c.code} ({c.symbol})</option>)}</SelectField>}
      <div className={s.buttons}><Button type="submit" busy={busy}>{busy ? 'Saving…' : 'Save changes'}</Button><Back /></div>
    </form>
  );
}

export function DeleteForm({ hasPassword }: { hasPassword: boolean }) {
  const { state, busy, problems, form } = useForm(deleteAccount);
  return (
    <form {...form} className={s.form}>
      {state.error && <Notice warn>{state.error}</Notice>}
      {hasPassword && <Current error={problems.current} />}
      <div className={s.buttons}><Button type="submit" busy={busy}>{busy ? 'Sending your request…' : 'Delete my account'}</Button><TextLink quiet href="/account">Keep my account</TextLink></div>
    </form>
  );
}
export function KeepForm() {
  const [error, setError] = useState<string>(), [busy, start] = useTransition();
  return <>{error && <Notice warn>{error}</Notice>}<Button block busy={busy} onClick={() => start(async () => { setError((await keepMine()).error); })}>Keep my account</Button></>;
}
