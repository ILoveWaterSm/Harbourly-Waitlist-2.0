import sharp from 'sharp';
import type { Moderation } from './moderation';
import { standInsAllowed } from './standin';

/** Pretends to look: turns down pictures that are nearly all pure red, and words with "refuse-me" in them. "check-down" and pure blue: no answer. Never runs on the live site. */
export function standInModeration(): Moderation {
  if (!standInsAllowed()) throw new Error('The image check stand-in cannot run here');
  return {
    async image(picture) {
      const [r, g, b] = (await sharp(picture).stats()).channels.map((c) => c.mean) as [number, number, number];
      if (b > 200 && r < 40 && g < 40) throw new Error('Pretend the image check is down');
      return !(r > 200 && g < 40 && b < 40);
    },
    async text(words) { if (words.includes('check-down')) throw new Error('Pretend the image check is down'); return !words.includes('refuse-me'); },
  };
}
