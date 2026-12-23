'use server';
import { redirect } from 'next/navigation';
import type { FormState } from '@/app/(account)/actions';
import { getOwnBooking, letGo, startPayment } from '@/lib/bookings';
import { allowed } from '@/lib/limits';
import { safely } from '@/lib/safely';
import { requireViewer } from '@/lib/viewer';
import { bookHref } from '../../coaches/[username]/book/href';

/** On to the provider's page. */
export async function pay(id: string, _: FormState): Promise<FormState> {
  return safely<FormState>(async () => {
    const viewer = await requireViewer(`/checkout/${id}`);
    if (!(await allowed(['pay', viewer.id]))) return { error: 'That’s a lot of tries in a short time. Wait a few minutes, then try again.' };
    redirect(await startPayment(viewer.id, id) ?? `/checkout/${id}`);
  });
}
/** Lets the time go at once, and back to choosing another. */
export async function chooseAnother(id: string, _: FormState): Promise<FormState> {
  return safely<FormState>(async () => {
    const viewer = await requireViewer(`/checkout/${id}`), booking = await getOwnBooking(viewer.id, id);
    if (!booking) redirect('/coaches');
    // Paid in another tab a moment ago: show that instead.
    if (await letGo(id) !== 'released') redirect(`/checkout/${id}/return`);
    redirect(bookHref(booking.coachUsername, booking.gameId));
  });
}
