import type { Metadata } from 'next';
import { TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { getAccount, getOpen, isOpen } from '@/lib/account';
import { requireViewer } from '@/lib/viewer';
import s from '../account.module.css';
import { DeleteForm } from '../forms';
import { ChangePage } from '../ChangePage';

export const metadata: Metadata = { title: 'Delete your account' };
const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
export default async function DeleteAccount() {
  const viewer = await requireViewer('/account/delete'), [a, open] = await Promise.all([getAccount(viewer.id), getOpen(viewer.id)]);
  if (isOpen(open)) return (
    <ChangePage viewer={viewer} title="You can’t delete your account yet" lead="Someone is counting on you, or money is still on its way. Once this is finished, come back here."><div className={s.page}><Card flush><dl>
      {open.asGamer > 0 && <div className={s.row}><dt>As a gamer</dt><dd>{count(open.asGamer, 'session', 'sessions')} to come, or to pay for or confirm</dd><dd><TextLink href="/sessions">My sessions</TextLink></dd></div>}
      {open.asCoach > 0 && <div className={s.row}><dt>As a coach</dt><dd>{count(open.asCoach, 'session', 'sessions')} to come, or waiting to be confirmed</dd><dd><TextLink href="/coach/sessions">Coach sessions</TextLink></dd></div>}
      {open.reports > 0 && <div className={s.row}><dt>Reports</dt><dd>{count(open.reports, 'open report', 'open reports')}<small>The team emails you when it’s settled.</small></dd></div>}
      {open.payouts > 0 && <div className={s.row}><dt>Payouts</dt><dd>{count(open.payouts, 'payout', 'payouts')} on the way to you</dd></div>}
    </dl></Card></div></ChangePage>
  );
  return (
    <ChangePage viewer={viewer} title="Delete your account?">
      <div className={s.form}>
        <ul className={s.list}>
          <li>You’re logged out everywhere at once.</li>
          {a.coach && <li>Your coach profile comes off the site at once, and nobody can book you.</li>}
          <li>The team then deletes your account and emails you when it’s done. After that, it can’t be brought back.</li>
          <li>Until then you can change your mind by logging in.</li>
        </ul>
      </div>
      <DeleteForm hasPassword={a.hasPassword} />
    </ChangePage>
  );
}
