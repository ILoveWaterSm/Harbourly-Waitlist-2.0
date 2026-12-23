'use server';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/app/(account)/actions';
import { confirmSession, LONGEST_REVIEW, postReview } from '@/lib/after';
import { allowed } from '@/lib/limits';
import { answerMove, askToMove, cancelBooking, keepTime, withdrawMove, type Outcome } from '@/lib/manage';
import { safely } from '@/lib/safely';
import { sessionPath, type Role } from '@/lib/sessions';
import { requireViewer } from '@/lib/viewer';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** Who is asking, and the session's page. The role only decides which page they go back to; what they may do is checked against the booking. */
async function begin(role: Role, id: string) {
  if (!UUID.test(id)) redirect('/dashboard');
  const path = sessionPath(role === 'coach' ? 'coach' : 'gamer', id), viewer = await requireViewer(path);
  return { path, who: viewer.id, ok: await allowed(['manage', viewer.id]) };
}
const BUSY = { error: 'That’s a lot of changes in a short time. Wait a few minutes, then try again.' };
const MOVED_ON = { error: 'This session has changed since you opened the page. Check how it stands now.' };

export async function cancel(role: Role, id: string, expected: Outcome, _: FormState): Promise<FormState> {
  return safely<FormState>(async () => {
    const { path, who, ok } = await begin(role, id);
    if (!ok) return BUSY;
    const done = await cancelBooking(who, id, expected);
    if (done === 'done') redirect(path);
    refresh();
    return done === 'changed' ? { error: 'The last hour before the session has begun, so the refund has changed. Check the new amount before you cancel.' } : MOVED_ON;
  });
}
export async function ask(role: Role, id: string, _: FormState, form: FormData): Promise<FormState> {
  return safely<FormState>(async () => {
    const { path, who, ok } = await begin(role, id);
    if (!ok) return BUSY;
    const times = form.getAll('at').map((v) => new Date(String(v)));
    if (!times.length || times.some((t) => Number.isNaN(t.getTime()))) return { error: 'Choose at least one time to offer.' };
    const done = await askToMove(who, id, times);
    if (done === 'done') redirect(path);
    refresh();
    return { count: { error: 'Choose up to three times.' }, taken: { error: 'One of those times was just taken. Check your choices, then send the request again.' },
      closed: { error: 'This session’s time can’t be changed any more.' }, gone: MOVED_ON }[done];
  });
}
export async function answer(role: Role, id: string, request: string, _: FormState, form: FormData): Promise<FormState> {
  return safely<FormState>(async () => {
    const { path, who, ok } = await begin(role, id), decline = form.get('decline') === '1', pick = new Date(String(form.get('at') ?? ''));
    if (!ok) return BUSY;
    if (!decline && Number.isNaN(pick.getTime())) return { error: 'Choose one of the times first.' };
    const done = UUID.test(request) ? await answerMove(who, id, request, decline ? null : pick) : 'gone';
    if (done === 'done') redirect(path);
    refresh();
    return done === 'late' ? { error: 'That time is too close now. Choose another, or decline.' } : MOVED_ON;
  });
}
export async function withdraw(role: Role, id: string, request: string, _: FormState): Promise<FormState> {
  return safely<FormState>(async () => {
    const { path, who } = await begin(role, id);
    if (UUID.test(request) && await withdrawMove(who, id, request)) redirect(path);
    refresh();
    return MOVED_ON;
  });
}
export async function keep(id: string, request: string, _: FormState): Promise<FormState> {
  return safely<FormState>(async () => {
    const { path, who } = await begin('gamer', id);
    if (UUID.test(request)) await keepTime(who, id, request);
    redirect(path);
  });
}

export async function confirm(id: string, _: FormState): Promise<FormState> {
  return safely<FormState>(async () => {
    const { path, who, ok } = await begin('gamer', id);
    if (!ok) return BUSY;
    if (await confirmSession(who, id)) redirect(path);
    refresh();
    return MOVED_ON;
  });
}
export async function review(id: string, _: FormState, form: FormData): Promise<FormState> {
  return safely<FormState>(async () => {
    const { who } = await begin('gamer', id), stars = Number(form.get('stars')), body = String(form.get('body') ?? '').replace(/\r\n/g, '\n').trim();
    if (!await allowed(['review', who])) return BUSY;
    const fields = { ...(![1, 2, 3, 4, 5].includes(stars) && { stars: 'Choose from 1 to 5 stars.' }), ...(body.length > LONGEST_REVIEW && { body: `Keep it to ${LONGEST_REVIEW} characters. This is ${body.length}.` }) };
    if (Object.keys(fields).length) return { fields };
    const done = await postReview(who, id, stars, body || null);
    refresh();
    return done ? {} : MOVED_ON;
  });
}
