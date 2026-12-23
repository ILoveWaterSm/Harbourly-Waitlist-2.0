import type { Metadata } from 'next';
import { ButtonLink } from '@/components/Button';
import { newAddress } from '@/lib/links';
import { requireViewer } from '@/lib/viewer';
import s from '../../account.module.css';
import { ConfirmEmailForm } from '../../forms';
import { ChangePage } from '../../ChangePage';

export const metadata: Metadata = { title: 'Confirm your new email', referrer: 'no-referrer' };
/** The link sent to a new address. Only the account that asked can use it. */
export default async function ConfirmEmail({ searchParams }: PageProps<'/account/email/confirm'>) {
  const token = String((await searchParams).token ?? ''), viewer = await requireViewer(`/account/email/confirm?token=${encodeURIComponent(token)}`), email = await newAddress(token, viewer.id);
  if (!email) return <ChangePage viewer={viewer} title="This link no longer works" lead="Links last 24 hours and work once, for the account that asked. Only the newest one we sent works."><div className={s.form}><div className={s.buttons}><ButtonLink href="/account/email">Send a new link</ButtonLink></div></div></ChangePage>;
  return <ChangePage viewer={viewer} title="Confirm your new email" lead={<>From now on you’ll log in with <b>{email}</b>, and we’ll email you there. We’ll tell your old address that it changed.</>}><ConfirmEmailForm token={token} /></ChangePage>;
}
