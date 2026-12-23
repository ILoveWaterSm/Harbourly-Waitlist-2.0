import type { Metadata } from 'next';
import { AccountPage } from '../AccountPage';
import { ForgotForm } from '../forms';

export const metadata: Metadata = { title: 'Forgot your password' };
export default function ForgotPassword() {
  return <AccountPage><ForgotForm /></AccountPage>;
}
