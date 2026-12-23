'use server';
import { redirect } from 'next/navigation';
import type { FormState } from '@/app/(account)/actions';
import { allowed } from '@/lib/limits';
import { openPayout, openPayoutDashboard } from '@/lib/payouts';
import { safely } from '@/lib/safely';
import { SUPPORT_EMAIL } from '@/lib/terms';
import { requireViewer } from '@/lib/viewer';

const PAGE = '/coach/payout', MANY = 'That’s a lot of tries in a short time. Wait a while, then try again.';
/** Off to the provider's own site, for the first time or to carry on. */
export async function goSetUp(_: FormState): Promise<FormState> {
  const viewer = await requireViewer(PAGE);
  if (!await allowed(['payout', viewer.id])) return { error: MANY };
  const to = await openPayout(viewer.id).catch((e: unknown) => { console.error(e); return 'broken' as const; });
  if (to === 'broken') return { error: `We couldn’t open the payout setup. Try again in a few minutes. If it keeps happening, write to ${SUPPORT_EMAIL}.` };
  if (to && 'lost' in to) return { error: `We couldn’t tell whether your account was made. Write to ${SUPPORT_EMAIL} and we’ll sort it out with you.` };
  redirect(to && 'url' in to ? to.url : PAGE);
}
export async function goToMoney(_: FormState): Promise<FormState> {
  return safely<FormState>(async () => {
    const viewer = await requireViewer(PAGE);
    if (!await allowed(['payout', viewer.id])) return { error: MANY };
    redirect(await openPayoutDashboard(viewer.id) ?? PAGE);
  });
}
