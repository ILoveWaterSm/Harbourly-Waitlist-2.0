'use client';
import { useState } from 'react';
import { Button, TextButton } from '@/components/Button';
import { Checkbox, Choice, control, FieldGroup, Part, select, SelectField, TextField } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { USERNAME_HINT } from '@/lib/people';
import { PRIVACY_URL, TERMS_URL } from '@/lib/terms';
import a from '../../account.module.css';
import { useForm } from '../../useForm';
import { finishSetup, type DetailsState } from './actions';
import s from './details.module.css';
import { PhoneField } from './PhoneField';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export type CountryChoice = { code: string; name: string; dialCode: string; coaches: boolean };

export function DetailsForm({ countries, guess, proven, wait, next }: { countries: CountryChoice[]; guess: string; proven: string | null; wait: number; next: string | null }) {
  const { state, busy, problems, form } = useForm<DetailsState>(finishSetup);
  const [country, setCountry] = useState(guess), [role, setRole] = useState('gamer'), [dismissed, dismiss] = useState<DetailsState>();
  const chosen = countries.find((c) => c.code === country), blocked = state !== dismissed && 'blocked' in state ? state.blocked : undefined;
  const invalid = !!problems.birthday || undefined;
  return (
    <>
      {blocked && (
        <div className={a.form} role="alert">
          <h1>{blocked === 'age' ? 'You need to be 18 or older to use Harbourly.' : 'Harbourly isn’t available in your country yet.'}</h1>
          <p className={a.text}>{blocked === 'age'
            ? 'We haven’t saved what you entered. You’re welcome back once you turn 18.'
            : 'We’re starting in Southeast Asia. We haven’t saved what you entered.'}</p>
          <p><TextButton quiet onClick={() => dismiss(state)}>{blocked === 'age' ? 'I typed the wrong date' : 'Choose another country'}</TextButton></p>
        </div>
      )}
      <form {...form} className={a.form} hidden={!!blocked}>
        <h1>Finish setting up your account</h1>
        {next && <input type="hidden" name="next" value={next} />}
        {state.error && <Notice warn>{state.error}</Notice>}
        <div className={s.pair}>
          <TextField label="First name" name="first" autoComplete="given-name" maxLength={50} error={problems.first} />
          <TextField label="Last name" name="last" autoComplete="family-name" maxLength={50} error={problems.last} />
        </div>
        <TextField label="Username" name="username" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={21} hint={USERNAME_HINT} error={problems.username} />
        <FieldGroup label="Date of birth" name="birthday" hint="Harbourly is for people 18 and over. Your date of birth is never shown to others." error={problems.birthday}>
          <div className={s.birthday}>
            <Part label="Day" id="day"><input id="day" name="day" className={control} inputMode="numeric" autoComplete="bday-day" maxLength={2} aria-invalid={invalid} /></Part>
            <Part label="Month" id="month"><select id="month" name="month" className={select} autoComplete="bday-month" defaultValue="" aria-invalid={invalid}>
              <option value="" disabled>Month</option>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select></Part>
            <Part label="Year" id="year"><input id="year" name="year" className={control} inputMode="numeric" autoComplete="bday-year" maxLength={4} aria-invalid={invalid} /></Part>
          </div>
        </FieldGroup>
        <SelectField label="Country you live in" name="country" autoComplete="country" value={country} onChange={(e) => setCountry(e.target.value)} error={problems.country}>
          <option value="" disabled>Choose a country</option>
          {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          <option value="other">Another country</option>
        </SelectField>
        <PhoneField country={country} dialCode={chosen?.dialCode} dialCodes={countries.map((c) => c.dialCode)} proven={proven} wait={wait} problem={problems.phone} />
        <FieldGroup label="What brings you here?" name="role" hint="Every account can book sessions, and you can start coaching later.">
          <Choice title="I’m looking for a coach" name="role" value="gamer" checked={role === 'gamer'} onChange={() => setRole('gamer')} />
          <Choice title="I want to coach" name="role" value="coach" checked={role === 'coach'} onChange={() => setRole('coach')} />
          {role === 'coach' && chosen && !chosen.coaches && <Notice title={`Coaching isn’t available in ${chosen.name} yet.`}>You can still book sessions as a gamer.</Notice>}
        </FieldGroup>
        <Checkbox name="terms" error={problems.terms}>I agree to the <a href={TERMS_URL} target="_blank" rel="noopener">Terms of Service</a> and <a href={PRIVACY_URL} target="_blank" rel="noopener">Privacy Policy</a>.</Checkbox>
        <Button type="submit" block busy={busy}>{busy ? 'Setting up your account…' : 'Finish setting up'}</Button>
      </form>
    </>
  );
}
