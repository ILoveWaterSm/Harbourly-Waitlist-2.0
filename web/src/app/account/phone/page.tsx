import type { Metadata } from 'next';
import { getAccount, getPlaces } from '@/lib/account';
import { showPhone } from '@/lib/people';
import { LIMITS } from '@/lib/time';
import { requireViewer } from '@/lib/viewer';
import { PhoneForm } from '../forms';
import { ChangePage } from '../ChangePage';

export const metadata: Metadata = { title: 'Change your phone number' };
export default async function ChangePhone() {
  const viewer = await requireViewer('/account/phone'), [a, places] = await Promise.all([getAccount(viewer.id), getPlaces(viewer.id)]), dialCodes = places.map((p) => p.dialCode);
  return <ChangePage viewer={viewer} title="Change your phone number" lead={<>Your number is <b>{showPhone(a.phone, dialCodes)}</b>. It stays until the new one is verified.</>}><PhoneForm place={places.find((p) => p.code === a.country)!} dialCodes={dialCodes} wait={LIMITS.codeResend} /></ChangePage>;
}
