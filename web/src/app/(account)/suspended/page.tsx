import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SUPPORT_EMAIL } from '@/lib/terms';
import { nextStep, signedInId } from '@/lib/viewer';
import { AccountPage } from '../AccountPage';
import s from '../account.module.css';

export const metadata: Metadata = { title: 'Account suspended' };
export default async function Suspended() {
  const id = await signedInId();
  if (!id) redirect('/login');
  const step = await nextStep(id, null);
  if (!step.startsWith('/suspended')) redirect(step);
  return (
    <AccountPage leave>
      <h1>Your account is suspended</h1>
      <p className={s.text}>We’ve emailed you the reason. If you think it’s a mistake, or you have money or a session waiting, write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
    </AccountPage>
  );
}
