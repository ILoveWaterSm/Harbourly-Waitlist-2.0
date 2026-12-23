import 'server-only';
import { notFound, redirect } from 'next/navigation';
import { getOwnBooking, runOut } from '@/lib/bookings';
import { getReference } from '@/lib/coaches';
import { requireViewer } from '@/lib/viewer';

/** The booking being paid for, with a hold that has run out released on the way. `late`: the hold is over, but a payment is still coming through. */
export async function loadCheckout(id: string, path: string) {
  const viewer = await requireViewer(path);
  let b = await getOwnBooking(viewer.id, id) ?? notFound(), late = false;
  if (b.status === 'pending_payment' && b.holdEnds <= new Date()) {
    // If the provider can't be reached, the time may already be paid for, so wait instead of saying it's gone.
    late = await runOut(id).catch((e: unknown) => { console.error(e); return 'finishing'; }) === 'finishing';
    b = await getOwnBooking(viewer.id, id) ?? notFound();
  }
  if (!['pending_payment', 'expired', 'confirmed'].includes(b.status)) redirect(`/sessions/${id}`);
  const { currencies } = await getReference(viewer.id);
  return { viewer, b, late, currency: currencies.get(b.currency)! };
}
