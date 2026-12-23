import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import s from './Button.module.css';

type Look = { look?: 'primary' | 'secondary' | 'warning'; small?: boolean; block?: boolean; children: ReactNode };
const cls = ({ look = 'primary', small, block }: Omit<Look, 'children'>) =>
  [s.button, s[look], small && s.small, block && s.block].filter(Boolean).join(' ');

/** One primary button per view. Warning is only for the last step of something destructive. */
export function Button({ look, small, block, busy, children, disabled, ...rest }: Look & { busy?: boolean } & Omit<ComponentProps<'button'>, 'className'>) {
  return (
    <button type="button" {...rest} disabled={disabled || busy} aria-busy={busy || undefined} className={cls({ look, small, block })}>
      {busy && <span className={s.spinner} aria-hidden="true" />}{children}
    </button>
  );
}
export function ButtonLink({ look, small, block, children, ...rest }: Look & Omit<ComponentProps<typeof Link>, 'className'>) {
  return <Link {...rest} className={cls({ look, small, block })}>{children}</Link>;
}
export function TextLink({ quiet, children, ...rest }: { quiet?: boolean; children: ReactNode } & Omit<ComponentProps<typeof Link>, 'className'>) {
  return <Link {...rest} className={quiet ? s.quietLink : s.link}>{children}</Link>;
}
export function TextButton({ quiet, children, ...rest }: { quiet?: boolean; children: ReactNode } & Omit<ComponentProps<'button'>, 'className'>) {
  return <button type="button" {...rest} className={quiet ? s.quietLink : s.link}>{children}</button>;
}
