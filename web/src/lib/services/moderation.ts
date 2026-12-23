import { standInModeration } from './moderation.standin';
import { pick } from './standin';

/** Looks at everything other people will see, before they do. True: fine to show. Not sure counts as no. Throws if it couldn't look, which is never a yes. */
export type Moderation = { image(picture: Buffer): Promise<boolean>; text(words: string): Promise<boolean> };

export function moderation(): Moderation {
  const { SIGHTENGINE_API_USER: user, SIGHTENGINE_API_SECRET: secret } = process.env;
  return pick('The image check', { SIGHTENGINE_API_USER: user, SIGHTENGINE_API_SECRET: secret }, () => sightengine(user!, secret!), standInModeration);
}

/** The most sure it may be that something is there. Swimwear and the like may score on the milder ones, so those aren't asked about. */
const MOST = 0.4;
const IMAGE = { nudity: ['sexual_activity', 'sexual_display', 'erotica', 'very_suggestive'], offensive: ['nazi', 'supremacist', 'terrorist'], gore: ['prob'] } as const;
const WORDS = ['sexual', 'discriminatory', 'insulting', 'violent', 'toxic'] as const;
/** Every number we go by has to be there. One that's missing means the service changed, not that the picture is fine. */
const under = (found: Record<string, unknown> | undefined, names: readonly string[]) => names.every((n) => {
  const x = found?.[n];
  if (typeof x !== 'number' || !(x >= 0 && x <= 1)) throw new Error(`The image check gave no answer about ${n}`);
  return x < MOST;
});

/** Sightengine (sightengine.com/docs). */
export function sightengine(user: string, secret: string, base = 'https://api.sightengine.com'): Moderation {
  async function ask(path: string, form: FormData) {
    form.set('api_user', user); form.set('api_secret', secret);
    const res = await fetch(base + path, { method: 'POST', body: form, signal: AbortSignal.timeout(20_000) });
    const a = await res.json().catch(() => ({})) as { status?: string; error?: { message?: string } } & Record<string, Record<string, unknown> | undefined>;
    if (!res.ok || a.status !== 'success') throw new Error(`The image check answered ${res.status} ${a.error?.message ?? ''}`);
    return a;
  }
  return {
    async image(picture) {
      const form = new FormData(); form.set('media', new Blob([new Uint8Array(picture)], { type: 'image/jpeg' }), 'image.jpg'); form.set('models', 'nudity-2.1,offensive-2.0,gore-2.0');
      const a = await ask('/1.0/check.json', form);
      return Object.entries(IMAGE).map(([model, names]) => under(a[model], names)).every(Boolean);
    },
    async text(words) {
      const form = new FormData(); form.set('text', words); form.set('lang', 'en'); form.set('mode', 'ml'); form.set('models', 'general');
      return under((await ask('/1.0/text/check.json', form)).moderation_classes, WORDS);
    },
  };
}
