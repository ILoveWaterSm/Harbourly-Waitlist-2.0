import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Picture } from '@/app/coach/setup/Picture';
import { TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Notice } from '@/components/Notice';
import { Avatar } from '@/components/Person';
import { Shell } from '@/components/Shell';
import { getAccount, getPlaces } from '@/lib/account';
import { imageUrl } from '@/lib/images';
import { showPhone } from '@/lib/people';
import { zoneName } from '@/lib/time';
import { requireViewer } from '@/lib/viewer';
import s from './account.module.css';
import { NamesForm } from './forms';
import { cityOf } from './zones';

export const metadata: Metadata = { title: 'Account settings' };
const SAVED: Record<string, string> = { email: 'Your email is changed. We’ve told your old address.', password: 'Your password is changed. You’ve been logged out on your other devices.', phone: 'Your new phone number is verified.', home: 'Saved. Times and prices now show this way everywhere.' };
export default async function AccountSettings({ searchParams }: PageProps<'/account'>) {
  const viewer = await requireViewer('/account'), saved = SAVED[String((await searchParams).saved)], [a, places] = await Promise.all([getAccount(viewer.id), getPlaces(viewer.id)]);
  return (
    <Shell viewer={viewer}>
      <h1>Account settings</h1>
      <div className={s.page}>
        {saved && <div role="status"><Notice>{saved}</Notice></div>}
        <Picture kind="avatar" title="Your photo" hint="JPG, PNG or WebP, up to 10 MB. We check it automatically before anyone sees it. Until a new one passes, the old one stays." now={a.avatar}><Avatar name={a.username} src={imageUrl(a.avatar)} size={96} /></Picture>
        <section className={s.part}><h2>Your name</h2><NamesForm first={a.first} last={a.last} username={a.username} coach={!!a.coach} /></section>
        <section className={s.part}><h2>Logging in and reaching you</h2><Card flush><dl>
          <Row name="Email" href="/account/email">{a.email}</Row>
          <Row name="Password" href="/account/password" act={a.hasPassword ? 'Change' : 'Add'}>{a.hasPassword ? 'Set' : 'None. You log in with Google'}</Row>
          <Row name="Phone" href="/account/phone">{showPhone(a.phone, places.map((p) => p.dialCode))}<small>Never shown to other people.</small></Row>
        </dl></Card></section>
        <section className={s.part}><h2>Where you are</h2><Card flush><dl>
          <Row name="Country" href="/account/home">{a.countryName}</Row>
          <Row name="Time zone" href="/account/home">{cityOf(a.zone)}, {zoneName(a.zone)}</Row>
          <Row name="Currency" href="/account/home">{a.currency}</Row>
        </dl></Card></section>
        <section className={s.part}><h2>Delete your account</h2><p className={s.text}>Your profile comes off the site at once, and the team deletes the account after that.</p><p><TextLink quiet href="/account/delete">Delete your account</TextLink></p></section>
      </div>
    </Shell>
  );
}
const Row = ({ name, href, act = 'Change', children }: { name: string; href: string; act?: string; children: ReactNode }) => <div className={s.row}><dt>{name}</dt><dd>{children}</dd><dd><TextLink href={href} aria-label={`${act} ${name.toLowerCase()}`}>{act}</TextLink></dd></div>;
