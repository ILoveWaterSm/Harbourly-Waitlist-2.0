'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from './Icon';
import s from './Nav.module.css';

const gamer: [string, string, IconName][] = [['/dashboard', 'Dashboard', 'home'], ['/coaches', 'Browse coaches', 'search'], ['/sessions', 'My sessions', 'calendar']];
const coaching: [string, string, IconName][] = [['/coach/dashboard', 'Coach dashboard', 'grid'], ['/coach/sessions', 'Coach sessions', 'calendar-check']];

export function Nav({ coach }: { coach: boolean }) {
  const path = usePathname();
  const block = (label: string, links: typeof gamer) => (
    <div className={s.block}>
      {coach && <p className={s.label}>{label}</p>}
      {links.map(([href, text, icon]) => (
        <Link key={href} href={href} className={s.link} aria-current={path === href || path.startsWith(href + '/') ? 'page' : undefined}>
          <Icon name={icon} size={19} />{text}
        </Link>
      ))}
    </div>
  );
  return (
    <nav className={s.nav} aria-label="Main">
      {block('Gamer', gamer)}
      {coach ? block('Coach', coaching) : <Link href="/coach/apply" className={s.become}>Become a coach</Link>}
    </nav>
  );
}
