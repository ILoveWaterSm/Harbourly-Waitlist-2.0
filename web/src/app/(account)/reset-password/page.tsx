import type { Metadata } from 'next';
import { ButtonLink } from '@/components/Button';
import { linkState } from '@/lib/links';
import { AccountPage } from '../AccountPage';
import s from '../account.module.css';
import { ResetForm } from '../forms';

export const metadata: Metadata = { title: 'Set a new password', referrer: 'no-referrer' };
export default async function ResetPassword({ searchParams }: PageProps<'/reset-password'>) {
  const { token, done } = await searchParams;
  if (done) return (
    <AccountPage>
      <h1>Your new password is set</h1>
      <p className={s.text}>We’ve signed you out everywhere, so log in with it now.</p>
      <ButtonLink block href="/login">Log in</ButtonLink>
    </AccountPage>
  );
  if (typeof token !== 'string' || (await linkState(token, 'reset')) !== 'good') return (
    <AccountPage>
      <h1>This link no longer works</h1>
      <p className={s.text}>Links to set a new password last 1 hour and work once. Ask for a new one and use the latest email.</p>
      <ButtonLink block href="/forgot-password">Send a new link</ButtonLink>
    </AccountPage>
  );
  return (
    <AccountPage>
      <h1>Set a new password</h1>
      <p className={s.text}>You’ll be signed out everywhere else.</p>
      <ResetForm token={token} />
    </AccountPage>
  );
}
