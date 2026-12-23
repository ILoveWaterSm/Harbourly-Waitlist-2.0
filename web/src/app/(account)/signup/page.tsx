import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { safeNext } from '@/lib/next';
import { nextStep, signedInId } from '@/lib/viewer';
import { AccountPage } from '../AccountPage';
import s from '../account.module.css';
import { EmailForm, GoogleButton } from '../forms';

export const metadata: Metadata = { title: 'Sign up' };
export default async function SignUp({ searchParams }: PageProps<'/signup'>) {
  const next = safeNext((await searchParams).next), id = await signedInId();
  if (id) redirect(await nextStep(id, next));
  return (
    <AccountPage>
      <h1>Create your account</h1>
      <GoogleButton next={next} />
      <p className={s.or}>or use your email</p>
      <EmailForm kind="signup" next={next} />
    </AccountPage>
  );
}
