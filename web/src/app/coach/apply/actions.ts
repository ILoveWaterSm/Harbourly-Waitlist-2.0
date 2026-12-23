'use server';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/app/(account)/actions';
import { hasChanged, problemsIn, type Answers } from '@/lib/application';
import { addGame, getApplication, removeGame, removeProof, saveDraft, startApplication, submitApplication, type Typed } from '@/lib/apply';
import { allowed } from '@/lib/limits';
import { safely } from '@/lib/safely';
import { requireViewer } from '@/lib/viewer';

const FORM = '/coach/apply/details', UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const BUSY = 'That’s a lot of changes in a short time. Wait a few minutes, then try again.';

export async function start(_: FormState): Promise<FormState> {
  return safely<FormState>(async () => {
    const viewer = await requireViewer('/coach/apply');
    redirect(await startApplication(viewer.id) ? FORM : '/coach/apply');
  });
}

/** Everything below changes someone's own application, and only while it can be changed. */
async function edit<T>(work: (who: string) => Promise<T | null>): Promise<{ done?: T; error?: string }> {
  return safely(async () => {
    const viewer = await requireViewer(FORM);
    if (!await allowed(['draft', viewer.id])) return { error: BUSY };
    const done = await work(viewer.id);
    return done === null ? { error: 'Your application can’t be changed any more. Reload this page to see how it stands.' } : { done };
  });
}
type Games = Answers['games'];
const games = async (who: string): Promise<Games> => (await getApplication(who))?.games ?? [];
export async function pickGame(game: string) { return edit<Games>(async (who) => await addGame(who, String(game)) && games(who)); }
export async function dropGame(id: string) { return edit<Games>(async (who) => UUID.test(id) && await removeGame(who, id) ? games(who) : null); }
export async function dropProof(id: string) { return edit<boolean>(async (who) => (UUID.test(id) && await removeProof(who, id) ? true : null)); }
/** Saves by itself while they type. */
export async function keepDraft(typed: Typed) { return edit<boolean>(async (who) => await saveDraft(who, tidy(typed)) || null); }
/** What arrives is only as good as whoever sent it. */
const tidy = (t: Typed): Typed => ({ ranks: Object.fromEntries(Object.entries(t?.ranks ?? {}).filter(([id]) => UUID.test(id)).slice(0, 20).map(([id, rank]) => [id, String(rank)])), link: String(t?.link ?? ''), story: String(t?.story ?? '') });

/** Continue: saves, and says what is missing or goes on to the last check. */
export async function review(_: FormState, form: FormData): Promise<FormState> {
  return safely<FormState>(async () => {
    const viewer = await requireViewer(FORM), text = (name: string) => String(form.get(name) ?? '').replace(/\r\n/g, '\n');
    const ranks = Object.fromEntries([...form.keys()].filter((k) => k.startsWith('rank-')).map((k) => [k.slice(5), text(k)]));
    if (!await allowed(['draft', viewer.id])) return { error: BUSY };
    if (!await saveDraft(viewer.id, tidy({ ranks, link: text('link'), story: text('story') }))) redirect('/coach/dashboard');
    const a = (await getApplication(viewer.id))!, fields = problemsIn(a);
    if (Object.keys(fields).length) return { fields };
    if (a.wait || !hasChanged(a, a.sent, a.flagged)) { refresh(); return {}; }
    redirect(`${FORM}?step=check`);
  });
}
export async function submit(_: FormState): Promise<FormState> {
  return safely<FormState>(async () => {
    const viewer = await requireViewer(FORM), done = await submitApplication(viewer.id);
    if (done === 'unfinished') redirect(FORM);
    redirect('/coach/dashboard');
  });
}
