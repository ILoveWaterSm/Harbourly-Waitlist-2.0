import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ButtonLink, TextLink } from '@/components/Button';
import { linkState } from '@/lib/links';
import { safeNext, withNext } from '@/lib/next';
import { readEmail } from '@/lib/people';
import { kept } from '@/lib/session';
import { LIMITS } from '@/lib/time';
import { AccountPage } from '../AccountPage';
import s from '../account.module.css';
import { VerifyForm } from '../forms';
import { ResendLink } from '../ResendLink';

export const metadata: Metadata = { title: 'Verify your email', referrer: 'no-referrer' };
export default async function VerifyEmail({ searchParams }: PageProps<'/verify-email'>) {
  const { token, done, next: to } = await searchParams, next = safeNext(to), pending = await kept('pending'), email = readEmail(pending?.email);
  const state = typeof token === 'string' ? await linkState(token, 'verify') : null;
  if (done || state === 'used') return (
    <AccountPage>
      <h1>Your email is verified</h1>
      <p className={s.text}>Log in with the password you chose, and finish setting up your account.</p>
      <ButtonLink block href={withNext('/login', next)}>Log in</ButtonLink>
    </AccountPage>
  );
  if (state === 'good') return (
    <AccountPage>
      <h1>Verify your email</h1>
      <p className={s.text}>One press to show this address is yours.</p>
      <VerifyForm token={token as string} next={next} />
    </AccountPage>
  );
  if (state === 'bad') return (
    <AccountPage>
      <h1>This link no longer works</h1>
      <p className={s.text}>Links last 24 hours, and only the newest one we sent works.</p>
      {email ? <><p className={s.text}>We can send a new one to <b>{email}</b>.</p><ResendLink wait={0} /></>
        : <><p className={s.text}>Log in with your email and password and we’ll send you a new one.</p><ButtonLink block href={withNext('/login', next)}>Log in</ButtonLink></>}
    </AccountPage>
  );
  if (!email) redirect('/signup');
  return (
    <AccountPage>
      <h1>Check your email</h1>
      <p className={s.text}>We’ve sent a message to <b>{email}</b>. Open it on this device and follow the link to carry on. It works for 24 hours.</p>
      <ResendLink wait={LIMITS.linkResend} />
      <p className={s.text}>Wrong address? <TextLink href={withNext('/signup', safeNext(pending?.next))}>Sign up again</TextLink></p>
    </AccountPage>
  );
}
