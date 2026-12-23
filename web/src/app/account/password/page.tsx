import type { Metadata } from 'next';
import { getAccount } from '@/lib/account';
import { requireViewer } from '@/lib/viewer';
import { PasswordForm, PasswordLink } from '../forms';
import { ChangePage } from '../ChangePage';

export const metadata: Metadata = { title: 'Your password' };
export default async function ChangePassword() {
  const viewer = await requireViewer('/account/password'), a = await getAccount(viewer.id);
  return a.hasPassword ? <ChangePage viewer={viewer} title="Change your password" lead="You’ll be logged out on your other devices."><PasswordForm /></ChangePage>
    : <ChangePage viewer={viewer} title="Add a password" lead="You log in with Google now. With a password, you can also log in with your email. We’ll email you a link to choose one."><PasswordLink email={a.email} /></ChangePage>;
}
