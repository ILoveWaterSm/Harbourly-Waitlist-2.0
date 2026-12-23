'use server';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { FormState } from '@/app/(account)/actions';
import type { Public } from '@/lib/evidence';
import { allowed } from '@/lib/limits';
import { goLive } from '@/lib/payouts';
import { finishProfile, getSetup, saveAbout, saveCaptions, saveHours, savePrices, type Saved } from '@/lib/profile';
import { STEPS } from '@/lib/profile-rules';
import { safely } from '@/lib/safely';
import { movePiece, removePicture } from '@/lib/uploads';
import { requireViewer } from '@/lib/viewer';

const BUSY = 'That’s a lot of changes in a short time. Wait a while, then try again.';
const HOME = '/coach/dashboard', step = (name: string) => `/coach/setup?step=${name}`;
const text = (form: FormData, name: string) => String(form.get(name) ?? ''), all = (form: FormData, name: string) => form.getAll(name).map(String);
/** What each step's form holds, by the start of its fields' names. */
const byId = (form: FormData, start: string) => [...new Set([...form.keys()].filter((k) => k.startsWith(start)).map((k) => k.slice(start.length)))];

/** While setting up, saving goes on to the next step. Once live, it stays where it is. */
async function save(from: string, to: string, work: (who: string) => Promise<Saved>): Promise<FormState> {
  return safely<FormState>(async () => {
    const viewer = await requireViewer(step(from));
    if (!await allowed(['profile', viewer.id])) return { error: BUSY };
    const r = await work(viewer.id);
    if (r === 'gone') redirect(HOME);
    if (r) return r;
    if ((await getSetup(viewer.id))?.status === 'live') { refresh(); return { done: true }; }
    if (to) redirect(to);
    const left = await finishProfile(viewer.id);
    if (left && left !== 'gone') redirect(step(left));
    await goLive(viewer.id);
    redirect(HOME);
  });
}
export async function about(_: FormState, form: FormData) { return save('about', step('photos'), (who) => saveAbout(who, { name: text(form, 'name'), bio: text(form, 'bio'), languages: all(form, 'languages') })); }
export async function hours(_: FormState, form: FormData) { return save('hours', step('prices'), (who) => saveHours(who, all(form, 'range'))); }
export async function prices(_: FormState, form: FormData) {
  return save('prices', step('showcase'), (who) => savePrices(who, Object.fromEntries(byId(form, 'price-').map((id) => [id, { price: text(form, `price-${id}`), credentials: all(form, `line-${id}`) }]))));
}
/** The last one. Saves the captions, then finishes the profile. */
export async function finish(_: FormState, form: FormData) { return save(STEPS.at(-1)!, '', (who) => saveCaptions(who, Object.fromEntries(byId(form, 'caption-').map((id) => [id, text(form, `caption-${id}`)])))); }

export async function takeDown(kind: Public, id?: string): Promise<{ error?: string }> {
  return safely(async () => {
    const viewer = await requireViewer('/coach/setup');
    if (kind !== 'avatar' && kind !== 'banner' && kind !== 'showcase') return {};
    await removePicture(viewer.id, kind, id === undefined ? undefined : String(id));
    refresh();
    return {};
  });
}
/** Moves a showcase image one place towards the start (-1) or the end (1). */
export async function move(id: string, by: number): Promise<{ error?: string }> {
  return safely(async () => {
    const viewer = await requireViewer('/coach/setup?step=showcase');
    if (!await allowed(['profile', viewer.id])) return { error: BUSY };
    await movePiece(viewer.id, String(id), by === 1 ? 1 : -1);
    refresh();
    return {};
  });
}
