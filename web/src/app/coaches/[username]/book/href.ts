/** The address of Pick a slot with a choice already made. `back` means they are returning from logging in. */
export function bookHref(username: string, game?: string, at?: Date, back?: boolean) {
  const q = new URLSearchParams();
  if (game) q.set('game', game);
  if (at) q.set('at', at.toISOString().slice(0, 16) + 'Z');
  if (back) q.set('back', '1');
  return `/coaches/${username}/book${q.size ? `?${q}` : ''}`;
}
