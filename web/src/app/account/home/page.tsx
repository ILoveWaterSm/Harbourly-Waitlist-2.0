import type { Metadata } from 'next';
import { getAccount, getPlaces } from '@/lib/account';
import { getReference } from '@/lib/coaches';
import { SUPPORT_EMAIL } from '@/lib/terms';
import { requireViewer } from '@/lib/viewer';
import { HomeForm } from '../forms';
import { ChangePage } from '../ChangePage';
import { zoneGroups } from '../zones';

export const metadata: Metadata = { title: 'Where you are' };
export default async function ChangeHome() {
  const viewer = await requireViewer('/account/home'), [a, places, { currencies }] = await Promise.all([getAccount(viewer.id), getPlaces(viewer.id), getReference(viewer.id)]);
  const lead = a.fixed ? <>Your country is <b>{a.countryName}</b> and your currency is <b>{a.currency}</b>. Your payouts and prices depend on them, so they can’t change here. To move, write to {SUPPORT_EMAIL}.</>
    : a.coach ? 'As a coach, you set prices and are paid in your country’s currency.' : undefined;
  return <ChangePage viewer={viewer} title="Where you are" lead={lead}><HomeForm now={a} places={places} currencies={[...currencies.values()].map(({ code, symbol }) => ({ code, symbol }))} zones={zoneGroups(places, a.zone)} coach={!!a.coach} fixed={a.fixed} /></ChangePage>;
}
