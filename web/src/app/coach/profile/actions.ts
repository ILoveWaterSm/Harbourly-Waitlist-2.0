'use server';
import { redirect } from 'next/navigation';
import type { FormState } from '@/app/(account)/actions';
import { allowed } from '@/lib/limits';
import { dropListing, dropListingProof, sendListing, startListing } from '@/lib/listings';
import { safely } from '@/lib/safely';
import { requireViewer } from '@/lib/viewer';

const GAMES = '/coach/profile?part=prices', page = (id: string) => `/coach/profile/games/${id}`;
const BUSY = 'That’s a lot of changes in a short time. Wait a while, then try again.';

/** Starts a listing for one more game, and goes to its page. */
export async function addGame(_: FormState, form: FormData): Promise<FormState> {
  return safely<FormState>(async () => {
    const viewer = await requireViewer(GAMES);
    if (!await allowed(['profile', viewer.id])) return { error: BUSY };
    const id = await startListing(viewer.id, String(form.get('game') ?? ''));
    redirect(id ? page(id) : GAMES);
  });
}
/** Sends a new game or a new rank to the team. */
export async function send(id: string, _: FormState, form: FormData): Promise<FormState> {
  return safely<FormState>(async () => {
    const viewer = await requireViewer(page(id));
    if (!await allowed(['profile', viewer.id])) return { error: BUSY };
    const r = await sendListing(viewer.id, id, { rank: String(form.get('rank') ?? ''), price: String(form.get('price') ?? '') });
    if (r && r !== 'gone') return r;
    redirect(r ? GAMES : page(id));
  });
}
export async function drop(id: string, _: FormState): Promise<FormState> {
  return safely<FormState>(async () => { await dropListing((await requireViewer(page(id))).id, id); redirect(GAMES); });
}
export async function dropProof(id: string): Promise<{ done?: boolean; error?: string }> {
  return safely(async () => {
    const viewer = await requireViewer(GAMES);
    return await dropListingProof(viewer.id, String(id)) ? { done: true } : { error: 'This can’t be changed any more. Reload the page to see how it stands.' };
  });
}
