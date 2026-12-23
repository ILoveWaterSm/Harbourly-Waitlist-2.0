import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { safeNext, withNext } from '@/lib/next';
import { PRIVACY_URL, TERMS_URL } from '@/lib/terms';
import { nextStep, signedInId } from '@/lib/viewer';
import { AccountPage } from '../../AccountPage';
import s from '../../account.module.css';
import { TermsForm } from '../../forms';

export const metadata: Metadata = { title: 'Updated terms' };
export default async function AcceptTerms({ searchParams }: PageProps<'/terms/accept'>) {
  const next = safeNext((await searchParams).next), id = await signedInId();
  if (!id) redirect(withNext('/login', next));
  const step = await nextStep(id, next);
  if (!step.startsWith('/terms/accept')) redirect(step);
  return (
    <AccountPage leave>
      <h1>Our terms have changed</h1>
      <p className={s.text}>Please read the new <a href={TERMS_URL} target="_blank" rel="noopener">Terms of Service</a> and <a href={PRIVACY_URL} target="_blank" rel="noopener">Privacy Policy</a>. You need to accept them to keep using your account.</p>
      <TermsForm next={next} />
      <p className={s.text}>Not ready? Sign out at the top of the page and come back when you are.</p>
    </AccountPage>
  );
}
