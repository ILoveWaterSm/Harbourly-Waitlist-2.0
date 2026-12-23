/** The coach application: its words and its rules. No database here, so the form in the browser and the server use the same ones. */
/** Sessions in a row, paid in full, before the New Coach label drops. `settle_booking` in the database counts them. */
export const NEW_COACH_SESSIONS = 5;
export const LONGEST = { rank: 40, link: 300, story: 500 } as const;

export type Proof = { id: string; name: string };
export type AppliedGame = { id: string; gameId: string; name: string; rank: string; proofs: Proof[] };
/** What a coach fills in. */
export type Answers = { games: AppliedGame[]; link: string; story: string };
export type Section = 'games' | 'link' | 'story';

/** Why the team sent it back, and the part to change. The team picks the code in `team.reject_coach`. */
export const REJECTIONS = {
  rank_not_shown: 'Your screenshots don’t show the rank you entered.',
  proof_unclear: 'Your screenshots are too hard to read.',
  rank_too_low: 'Your rank is below what we ask of coaches in that game.',
  link: 'We couldn’t tell that the profile you linked to is yours.',
  story: 'We’d like to know more about why you want to coach.',
  other: 'Something needs changing. The team’s note says what.',
} as const;
export type Rejection = keyof typeof REJECTIONS;
/** The ones that fit a single game or rank. The team picks one in `team.decline_game`. */
export type GameRejection = Exclude<Rejection, 'link' | 'story'>;
/** What to do about it, by the part the team pointed at. */
export const TO_CHANGE: Record<Section | 'any', string> = {
  games: 'Change a rank or its screenshots', link: 'Change or remove your profile link', story: 'Change what you wrote about coaching', any: 'Change your application',
};

/** Each part as one value, so two versions can be compared. The order things were added in doesn't count. */
export const asSent = (a: Answers): Record<Section, string> => ({
  games: JSON.stringify(a.games.map((g) => [g.gameId, g.rank.trim(), g.proofs.map((p) => p.id).sort()] as const).sort((x, y) => (x[0] < y[0] ? -1 : 1))),
  link: a.link.trim(), story: a.story.trim(),
});
/** Whether the part the team pointed at differs from what was last sent. */
export function hasChanged(a: Answers, sent: Record<Section, string> | null, flagged: Section | 'any' | null) {
  if (!sent || !flagged) return true;
  const now = asSent(a);
  return (flagged === 'any' ? (['games', 'link', 'story'] as const) : [flagged]).some((part) => now[part] !== sent[part]);
}

/** A web address with its https:// added if it was left out. Null if it isn't one. */
export function readLink(typed: string): string | null {
  const text = typed.trim(), full = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(full);
    return /^https?:$/.test(url.protocol) && /^[^.\s]+(\.[^.\s]+)+$/.test(url.hostname) && !url.username && full.length <= LONGEST.link && !/\s/.test(text) ? full : null;
  } catch { return null; }
}

/** What is still missing or wrong, by field. Empty when it can be sent. */
export function problemsIn(a: Answers): Record<string, string> {
  const out: Record<string, string> = {};
  if (!a.games.length) out.games = 'Add at least one game you can coach.';
  for (const g of a.games) {
    if (!g.rank.trim()) out[`rank-${g.id}`] = 'Enter your rank or top achievement.';
    else if (g.rank.trim().length > LONGEST.rank) out[`rank-${g.id}`] = `Keep it to ${LONGEST.rank} characters.`;
    if (!g.proofs.length) out[`proof-${g.id}`] = 'Add at least one screenshot that shows this rank.';
  }
  if (a.link.trim() && !readLink(a.link)) out.link = 'That isn’t a full web address. Copy it from your browser, or leave this empty.';
  if (!a.story.trim()) out.story = 'Tell us what made you start coaching.';
  else if (a.story.trim().length > LONGEST.story) out.story = `Keep it to ${LONGEST.story} characters.`;
  return out;
}
