import type { Metadata } from 'next';
import { ButtonLink } from '@/components/Button';
import { getAccount } from '@/lib/account';
import { requireViewer } from '@/lib/viewer';
import s from '../account.module.css';
import { EmailForm } from '../forms';
import { ChangePage } from '../ChangePage';

export const metadata: Metadata = { title: 'Change your email' };
export default async function ChangeEmail() {
  const viewer = await requireViewer('/account/email'), a = await getAccount(viewer.id), now = <>Your email is <b>{a.email}</b>.</>;
  if (!a.hasPassword) return <ChangePage viewer={viewer} title="Change your email" lead={<>{now} It comes from the Google account you log in with. To use another one, add a password first.</>}><div className={s.form}><div className={s.buttons}><ButtonLink href="/account/password">Add a password</ButtonLink></div></div></ChangePage>;
  return <ChangePage viewer={viewer} title="Change your email" lead={now}><EmailForm /></ChangePage>;
}
