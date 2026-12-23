import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Notice } from '@/components/Notice';
import { getCoaches } from '@/lib/coaches';
import { safeNext } from '@/lib/next';
import { readSession } from '@/lib/session';
import { nextStep, signedInId } from '@/lib/viewer';
import { AccountPage } from '../AccountPage';
import s from '../account.module.css';
import { EmailForm, GoogleButton } from '../forms';

export const metadata: Metadata = { title: 'Log in' };
export default async function LogIn({ searchParams }: PageProps<'/login'>) {
  const query = await searchParams, next = safeNext(query.next), id = await signedInId();
  if (id) redirect(await nextStep(id, next));
  const { ended } = await readSession(), booking = next?.match(/^\/coaches\/([a-z0-9._]+)\/book(?=[?/]|$)/)?.[1];
  const coach = booking ? (await getCoaches(null, booking))[0]?.name : undefined;
  const why = ended ? 'Your session ended, so you need to log in once more.'
    : coach ? 'You’ll come straight back to the time you were choosing.'
    : next ? 'You need to be logged in to see that page. You’ll go straight to it after.' : null;
  return (
    <AccountPage>
      <h1>{coach ? `Log in to book with ${coach}` : ended ? 'Log in again' : next ? 'Log in to continue' : 'Log in'}</h1>
      {why && <p className={s.text}>{why}</p>}
      {query.google === 'failed' && <Notice warn title="Google didn’t log you in">Nothing has changed on your account. Try again, or use your email and password.</Notice>}
      <GoogleButton next={next} />
      <p className={s.or}>or use your email</p>
      <EmailForm kind="login" next={next} />
    </AccountPage>
  );
}
