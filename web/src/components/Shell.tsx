import Link from 'next/link';
import type { ReactNode } from 'react';
import { imageUrl } from '@/lib/images';
import type { Viewer } from '@/lib/viewer';
import { ButtonLink } from './Button';
import { Icon } from './Icon';
import { MobileMenu } from './MobileMenu';
import { Nav } from './Nav';
import { Avatar } from './Person';
import s from './Shell.module.css';

const HOME = process.env.NEXT_PUBLIC_MARKETING_URL ?? 'https://www.harbourly.gg';

/** Top bar on every page; sidebar when signed in, unless the page asks for `focus` (checkout, forms).
 *  `action` means the page has its own green button, so Sign up steps back.
 *  `leave` is for someone logged in whose account isn't ready yet: the bar offers only Sign out. */
export function Shell({ viewer, focus, action, narrow, leave, children }: { viewer: Viewer | null; focus?: boolean; action?: boolean; narrow?: boolean; leave?: boolean; children: ReactNode }) {
  const side = !!viewer && !focus;
  return (
    <>
      <a className={s.skip} href="#main">Skip to content</a>
      <header className={s.top}>
        <Link className={s.logo} href={viewer ? '/dashboard' : HOME} aria-label={viewer ? 'Harbourly, your dashboard' : 'Harbourly home'}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width={162} height={42} />
        </Link>
        {viewer ? (
          <div className={s.right}>
            <Link className={s.user} href="/account" aria-label={`${viewer.username}, account settings`}>
              <Avatar name={viewer.username} src={imageUrl(viewer.avatar)} size={36} />{viewer.username}
            </Link>
            <form className={s.wide} action="/logout" method="post"><button className={s.signOut}>Sign out</button></form>
            <MobileMenu>
              <Link className={s.menuUser} href="/account">
                <Avatar name={viewer.username} src={imageUrl(viewer.avatar)} />
                <span><b>{viewer.username}</b><small>Account settings</small></span>
              </Link>
              <Nav coach={viewer.coach} />
              <form action="/logout" method="post"><button className={s.menuOut}><Icon name="logout" size={18} />Sign out</button></form>
            </MobileMenu>
          </div>
        ) : leave ? (
          <form action="/logout" method="post"><button className={s.signOut}>Sign out</button></form>
        ) : (
          <div className={s.right}>
            <ButtonLink look="secondary" small href="/login">Log in</ButtonLink>
            <ButtonLink look={action ? 'secondary' : 'primary'} small href="/signup">Sign up</ButtonLink>
          </div>
        )}
      </header>
      <div className={side ? s.withSide : s.plain}>
        {side && <aside className={s.side}><Nav coach={viewer.coach} /></aside>}
        <main id="main" className={narrow ? `${s.main} ${s.narrow}` : s.main}>{children}</main>
      </div>
    </>
  );
}
