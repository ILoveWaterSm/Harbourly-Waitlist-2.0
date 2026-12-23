'use server';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/app/(account)/actions';
import { askedPhone, askForEmail, askToDelete, changePassword, finishEmail, getAccount, getPlaces, keepAccount, rememberPhone, saveHome, saveNames, savePhone, type Told } from '@/lib/account';
import { goLive } from '@/lib/payouts';
import { allowed, visitorIp } from '@/lib/limits';
import { emailLink } from '@/lib/links';
import { readPhone } from '@/lib/people';
import { textCode, tryCode } from '@/lib/phone-check';
import { safely } from '@/lib/safely';
import { endOtherSessions, endSession } from '@/lib/session';
import { nextStep, requireViewer, signedInId } from '@/lib/viewer';

/** Someone logged in, within the limit. */
async function me(path = '/account') {
  const viewer = await requireViewer(path);
  return { who: viewer.id, busy: !(await allowed(['account', viewer.id])) && { error: 'That’s a lot of changes in a short time. Try again in an hour.' } };
}
const said = (told: Told): FormState => told ?? { done: true };

export const changeNames = async (_: FormState, form: FormData): Promise<FormState> => safely(async () => {
  const { who, busy } = await me(); if (busy) return busy;
  const told = await saveNames(who, { first: form.get('first'), last: form.get('last'), username: form.get('username') });
  if (!told) refresh();
  return said(told);
});

export const newEmail = async (_: FormState, form: FormData): Promise<FormState> => safely(async () => {
  const { who, busy } = await me('/account/email'); if (busy) return busy;
  return said(await askForEmail(who, form.get('email'), form.get('current'), await visitorIp()));
});
/** The button on the page the emailed link opens. A button, so that mail scanners opening the link don't use it up. */
export const confirmEmail = async (_: FormState, form: FormData): Promise<FormState> => safely(async () => {
  const { who, busy } = await me('/account/email'); if (busy) return busy;
  const token = String(form.get('token')), answer = await finishEmail(who, token, await visitorIp());
  if (answer === 'taken') return { error: 'That address now belongs to another account, so your email hasn’t changed.' };
  if (answer === 'gone') redirect(`/account/email/confirm?token=${encodeURIComponent(token)}`);
  await endOtherSessions(who);
  redirect('/account?saved=email');
});

export const newPassword = async (_: FormState, form: FormData): Promise<FormState> => safely(async () => {
  const { who, busy } = await me('/account/password'); if (busy) return busy;
  const told = await changePassword(who, form.get('current'), form.get('password'), await visitorIp()); if (told) return told;
  await endOtherSessions(who);
  redirect('/account?saved=password');
});
/** For someone who logs in with Google: the link proves they own the address before a password can open the account. */
export const mailPasswordLink = async (): Promise<FormState> => safely(async () => {
  const { who, busy } = await me('/account/password'); if (busy) return busy;
  const { email } = await getAccount(who);
  if (!(await allowed(['mailGap', email]))) return { error: 'We sent one a moment ago. Give it a minute to arrive.' };
  if (!(await allowed(['mail', email], ['mailIp', await visitorIp()]))) return { error: 'We’ve sent several already. Check your spam folder, or try again in an hour.' };
  await emailLink(who, 'reset');
  return { done: true };
});

export const textNewPhone = async (country: string, typed: string): Promise<{ phone?: string; error?: string }> => safely(async () => {
  const { who, busy } = await me('/account/phone'); if (busy) return busy;
  const now = await getAccount(who), number = readPhone(typed, (await getPlaces(who)).find((p) => p.code === country)?.dialCode ?? '+');
  if (!number) return { error: 'Check that number. Include the country code if it isn’t from the country you live in.' };
  if (number === now.phone) return { error: 'That’s the number you have now.' };
  const error = await textCode(who, number); if (error) return { error };
  await rememberPhone(who, number);
  return { phone: number };
});
/** Checks the code against the number we texted, as we remember it, so a code for one phone can't prove another. */
export const checkNewPhone = async (code: string): Promise<{ right?: boolean; error?: string }> => safely(async () => {
  const { who } = await me('/account/phone'), phone = await askedPhone(who); if (!phone) return { error: 'Send a code first.' };
  const error = await tryCode(who, phone, code); if (error) return { error };
  await savePhone(who, phone);
  await goLive(who);      // for a coach, it may have been the last thing left
  redirect('/account?saved=phone');
});

export const changeHome = async (_: FormState, form: FormData): Promise<FormState> => safely(async () => {
  const { who, busy } = await me('/account/home'); if (busy) return busy;
  const told = await saveHome(who, { country: form.get('country'), zone: form.get('zone'), currency: form.get('currency') }); if (told) return told;
  redirect('/account?saved=home');
});

export const deleteAccount = async (_: FormState, form: FormData): Promise<FormState> => safely(async () => {
  const { who, busy } = await me('/account/delete'); if (busy) return busy;
  const told = await askToDelete(who, form.get('current'), await visitorIp());
  if (told === 'open') { refresh(); return {}; }
  if (told) return told;
  await endSession();
  redirect('/closing?done=1');
});
export const keepMine = async (): Promise<FormState> => safely(async () => {
  const id = await signedInId(); if (!id) redirect('/login');
  await keepAccount(id);
  redirect(await nextStep(id, null));
});
