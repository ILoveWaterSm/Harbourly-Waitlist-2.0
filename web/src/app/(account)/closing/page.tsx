import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { KeepForm } from '@/app/account/forms';
import { ButtonLink } from '@/components/Button';
import { nextStep, signedInId } from '@/lib/viewer';
import { AccountPage } from '../AccountPage';
import s from '../account.module.css';

export const metadata: Metadata = { title: 'Your account is being deleted' };
/** After asking for the account to be deleted: once on the way out, and again if they log in before the team has done it. */
export default async function Closing({ searchParams }: PageProps<'/closing'>) {
  const id = await signedInId();
  if (!id) {
    if (!(await searchParams).done) redirect('/login');
    return <AccountPage><h1>We’ve got your request</h1><p className={s.text}>You’re logged out, and your account is off the site. The team will delete it and email you when it’s done. If you change your mind before then, log in to keep it.</p><ButtonLink block look="secondary" href="/coaches">Browse coaches</ButtonLink></AccountPage>;
  }
  const step = await nextStep(id, null);
  if (!step.startsWith('/closing')) redirect(step);
  return <AccountPage leave><h1>Your account is being deleted</h1><p className={s.text}>You asked us to delete it, and the team hasn’t finished yet. You can still keep it, with everything as it was.</p><KeepForm /></AccountPage>;
}
