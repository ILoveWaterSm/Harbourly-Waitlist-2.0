import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { db, readAs } from '@/lib/db';
import { safeNext, withNext } from '@/lib/next';
import { LIMITS } from '@/lib/time';
import { nextStep, signedInId } from '@/lib/viewer';
import { AccountPage } from '../../AccountPage';
import { DetailsForm, type CountryChoice } from './DetailsForm';

export const metadata: Metadata = { title: 'Finish setting up' };
export default async function Details({ searchParams }: PageProps<'/signup/details'>) {
  const next = safeNext((await searchParams).next), id = await signedInId();
  if (!id) redirect(withNext('/login', next));
  const step = await nextStep(id, next);
  if (!step.startsWith('/signup/details')) redirect(step);
  const countries = await readAs(id, (tx) => tx<CountryChoice[]>`select code, name, dial_code as "dialCode", payout_provider is not null as coaches from countries order by name`);
  const [check] = await db()<{ phone: string }[]>`
    select phone from phone_checks where user_id = ${id} and verified_at > now() - ${LIMITS.phoneCheck} * interval '1 millisecond'`;
  const from = (await headers()).get('x-vercel-ip-country') ?? '';
  return (
    <AccountPage leave>
      <DetailsForm countries={[...countries]} guess={countries.some((c) => c.code === from) ? from : ''} proven={check?.phone ?? null} wait={LIMITS.codeResend} next={next} />
    </AccountPage>
  );
}
