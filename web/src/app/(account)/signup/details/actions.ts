'use server';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { allowed, visitorIp } from '@/lib/limits';
import { safeNext } from '@/lib/next';
import { isAdult, readBirthday, readName, readPhone, readUsername } from '@/lib/people';
import { safely } from '@/lib/safely';
import { phone } from '@/lib/services/phone';
import { TERMS_VERSION } from '@/lib/terms';
import { LIMITS } from '@/lib/time';
import { nextStep, signedInId } from '@/lib/viewer';
import type { FormState } from '../../actions';

type Country = { code: string; dial_code: string; currency: string; time_zone: string; payout_provider: string | null };
const country = async (code: unknown) => (typeof code === 'string' ? (await db()<Country[]>`select * from countries where code = ${code}`)[0] : undefined);

/** Someone logged in who has not set up their account yet. Everyone else is sent where they belong. */
async function newcomer() {
  const id = await signedInId();
  if (!id) redirect('/login');
  if ((await db()`select 1 from accounts where id = ${id}`).length) redirect(await nextStep(id, null));
  return id;
}

export async function sendCode(where: string, typed: string): Promise<{ phone?: string; error?: string }> {
  return safely(async () => {
    const id = await newcomer(), number = readPhone(typed, (await country(where))?.dial_code ?? '+');
    if (!number) return { error: 'Check that number. Include the country code if it isn’t from the country you chose.' };
    if (!(await allowed(['codeGap', id]))) return { error: 'We texted you a moment ago. Give it half a minute to arrive.' };
    if (!(await allowed(['codeUser', id], ['codeUserDay', id], ['codePhone', number], ['codeIp', await visitorIp()])))
      return { error: 'That’s a lot of codes in a short time. Try again in an hour.' };
    const sent = await phone().sendCode(number);
    if (sent === 'refused') return { error: 'We can’t text that number. Check it, or use another mobile number.' };
    if (sent === 'wait') return { error: 'That number has had several codes already. Wait 10 minutes, then try again.' };
    await db()`insert into phone_checks (user_id, phone) values (${id}, ${number}) on conflict (user_id) do update set phone = excluded.phone, sent_at = now(), verified_at = null`;
    return { phone: number };
  });
}

/** Checks the code against the number we texted, as we remember it, so a code for one phone can't prove another. */
export async function checkCode(code: string): Promise<{ right?: boolean; error?: string }> {
  return safely(async () => {
    const id = await newcomer();
    const [check] = await db()<{ phone: string }[]>`select phone from phone_checks where user_id = ${id}`;
    if (!check || !/^\d{6}$/.test(String(code))) return { error: 'Enter the 6 digits from the text message.' };
    if (!(await allowed(['codeTry', id], ['codeTry', check.phone]))) return { error: 'Too many wrong codes. Try again in an hour.' };
    const answer = await phone().checkCode(check.phone, code);
    if (answer === 'wrong') return { error: 'That code doesn’t match. Check the latest text and try again.' };
    if (answer === 'expired') return { error: 'That code has run out. Send a new one.' };
    if (answer === 'wait') return { error: 'Too many wrong codes. Wait 10 minutes, then send a new one.' };
    await db()`update phone_checks set verified_at = now() where user_id = ${id} and phone = ${check.phone}`;
    return { right: true };
  });
}

export type DetailsState = FormState & { blocked?: 'age' | 'country' };

/** Makes the account. Everything the page asks is checked again here, and the proven phone comes from our own record. */
export async function finishSetup(_: DetailsState, form: FormData): Promise<DetailsState> {
  return safely<DetailsState>(async () => {
    const id = await newcomer(), next = safeNext(form.get('next')), place = await country(form.get('country'));
    const birthday = readBirthday(form.get('day'), form.get('month'), form.get('year'));
    if (birthday && !isAdult(birthday, place?.time_zone ?? 'UTC')) return { blocked: 'age' };
    if (form.get('country') === 'other') return { blocked: 'country' };

    const first = readName(form.get('first')), last = readName(form.get('last')), name = readUsername(form.get('username'));
    const [proven] = await db()<{ phone: string; at: Date }[]>`
      select phone, verified_at as at from phone_checks where user_id = ${id} and verified_at > now() - ${LIMITS.phoneCheck} * interval '1 millisecond'`;
    const fields = {
      ...(!first && { first: 'Enter your first name.' }), ...(!last && { last: 'Enter your last name.' }),
      ...('problem' in name && { username: name.problem }),
      ...(!birthday && { birthday: 'Enter the day, month and year you were born, like 14 March 1999.' }),
      ...(!place && { country: 'Choose the country you live in.' }),
      ...(!proven && { phone: 'Verify your phone number to continue.' }),
      ...(form.get('terms') !== 'on' && { terms: 'Accept the terms to continue.' }),
    };
    if ('problem' in name || !place || Object.keys(fields).length) return { fields };

    const made = await db().begin(async (tx) => {
      const [row] = await tx`
        insert into accounts (id, username, first_name, last_name, date_of_birth, phone, phone_verified_at, country, time_zone, currency, terms_version, terms_accepted_at)
        values (${id}, ${name.username}, ${first}, ${last}, ${birthday}, ${proven!.phone}, ${proven!.at}, ${place.code}, ${place.time_zone}, ${place.currency}, ${TERMS_VERSION}, now())
        on conflict do nothing returning id`;
      if (row) await tx`delete from phone_checks where user_id = ${id}`;
      return !!row;
    });
    // Nothing made: the username went to someone else, or a second press of the button already made this account.
    if (!made && !(await db()`select 1 from accounts where id = ${id}`).length) return { fields: { username: `${name.username} is taken. Try another.` } };
    const step = await nextStep(id, next);
    redirect(form.get('role') === 'coach' && place.payout_provider && step === '/dashboard' ? '/coach/apply' : step);
  });
}
