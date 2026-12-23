'use server';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/app/(account)/actions';
import { holdTime } from '@/lib/bookings';
import { db } from '@/lib/db';
import { allowed } from '@/lib/limits';
import { goLive } from '@/lib/payouts';
import { textCode, tryCode } from '@/lib/phone-check';
import { safely } from '@/lib/safely';
import { requireViewer } from '@/lib/viewer';
import { bookHref } from './href';

export type HoldState = FormState & { lost?: { at: string; taken: boolean } };

/** Continue to checkout. Someone logged out goes to log in first, and comes back to the same choice. */
export async function hold(_: HoldState, form: FormData): Promise<HoldState> {
  return safely<HoldState>(async () => {
    const [username, game, at] = ['coach', 'game', 'at'].map((k) => String(form.get(k) ?? '')) as [string, string, string];
    if (!/^[a-z0-9._]{3,20}$/.test(username)) return { error: 'We couldn’t find that coach. Go back to all coaches and try again.' };
    const start = new Date(at);
    if (!at || Number.isNaN(start.getTime())) return { fields: { at: 'Choose a time to continue.' } };
    const viewer = await requireViewer(bookHref(username, game, start, true));
    if (!(await allowed(['hold', viewer.id]))) return { error: 'You’ve held a lot of times in the last hour. Wait a while, then try again.' };
    const held = await holdTime(viewer.id, username, game, start);
    if ('booking' in held) redirect(`/checkout/${held.booking}`);
    refresh();
    if (held.problem === 'taken' || held.problem === 'gone') return { lost: { at: start.toISOString(), taken: held.problem === 'taken' } };
    return { error: { coach: 'This coach can’t be booked for that game any more. Choose another game, or another coach.', own: 'This is your own profile, so you can’t book it.', phone: 'Verify your phone to book.' }[held.problem] };
  });
}

/** For an account whose phone isn't proven. The number comes from the account, never from the page. */
const unproven = async (path: string) => {
  const viewer = await requireViewer(path);
  return (await db()<{ id: string; phone: string }[]>`select id, phone from accounts where id = ${viewer.id} and phone_verified_at is null`)[0];
};
export async function sendPhoneCode(): Promise<{ error?: string }> {
  return safely(async () => {
    const who = await unproven('/coaches');
    return { error: who && await textCode(who.id, who.phone) };
  });
}
export async function checkPhoneCode(code: string): Promise<{ error?: string }> {
  return safely(async () => {
    const who = await unproven('/coaches'), error = who && await tryCode(who.id, who.phone, code);
    if (error) return { error };
    if (who) await db()`update accounts set phone_verified_at = now() where id = ${who.id} and phone = ${who.phone}`;
    if (who) await goLive(who.id);      // for a coach, it may have been the last thing left
    refresh();
    return {};
  });
}
