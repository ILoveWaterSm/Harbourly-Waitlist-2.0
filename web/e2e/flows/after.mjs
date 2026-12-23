// After the session: confirming, being paid, and reviews.
const heading = (p, name, level = 2) => p.getByRole('heading', { level, name, exact: typeof name === 'string' }).waitFor();
const text = (p, words) => p.getByText(words).first().waitFor();
const press = (p, name) => p.getByRole('button', { name, exact: true }).click();
const go = (id, role) => `${role === 'coach' ? '/coach' : ''}/sessions/${id}`;

export default {
  'confirm, the coach is paid, and one review reaches the coach': async (t) => {
    const { open, ok, shot, fits, gamer, booking, near, sql, job } = t, me = await gamer(), id = await booking(me, 'tidewalker', near(-5), 'pending_confirmation', { release_at: near(68), ended_at: near(-4) }), g = await open(me), c = await open('tidewalker');
    await c.goto(go(id, 'coach')); await heading(c, `Waiting for ${me} to confirm`); await shot(c, 'after-coach-waiting');
    await g.goto('/dashboard'); await heading(g, 'Did the session go ahead?', 3); await g.goto(go(id)); await heading(g, 'Did the session go ahead?'); await fits(g); await shot(g, 'after-pending');
    await g.goto('/dashboard'); await g.getByRole('link', { name: 'Confirm session' }).click(); await heading(g, 'Confirm your session with Tidewalker went ahead?'); await text(g, 'After this you can only report payment problems, for up to 30 days.'); await shot(g, 'after-confirm');
    await g.getByRole('link', { name: 'Not yet' }).click(); await heading(g, 'Did the session go ahead?'); await g.getByRole('link', { name: 'Confirm session' }).click();
    await press(g, 'Confirm session'); await heading(g, 'How was your session with Tidewalker?'); await fits(g); await shot(g, 'after-review');
    const at = await open(me, { phone: true }); await at.goto(go(id)); await heading(at, 'How was your session with Tidewalker?'); await shot(at, 'after-review-phone');
    await job(); await c.reload(); await heading(c, /^You’ve been paid ₱/); await text(c, `${me} confirmed the session on`); await text(c, 'Sent to your Xendit account on');
    const [paid] = await sql`select t.amount, b.price, p.account from transfers t join bookings b on b.id = t.booking_id join standin.payouts p on p.id = t.id where b.id = ${id}`; ok(paid.amount === paid.price - Math.round(paid.price * 0.12) && paid.account === 'test_tidewalker', JSON.stringify(paid));
    await press(g, 'Post review'); await text(g, 'Choose from 1 to 5 stars.'); await g.getByRole('radio', { name: '4 stars' }).check(); await text(g, '4 out of 5'); await g.getByLabel('Your review').fill('Clear plan.\nMy draft picks are much better.'); await text(g, '43 of 500 characters.'); await shot(g, 'after-review-filled');
    await press(g, 'Post review'); await heading(g, 'Your review of Tidewalker'); await text(g, 'Reviews can’t be edited once posted.'); await g.getByRole('img', { name: '4 out of 5 stars' }).waitFor(); await fits(g); await shot(g, 'after-reviewed');
    await c.reload(); await heading(c, `${me}’s review`); await text(c, 'My draft picks are much better.'); await shot(c, 'after-coach-paid'); await fits(c);
    const v = await open(); await v.goto('/coaches/tidewalker'); await text(v, 'My draft picks are much better.');
  },
  'less than a day left, then nobody answers and it pays by itself': async (t) => {
    const { open, gamer, booking, near, sql, job } = t, me = await gamer(), id = await booking(me, 'vexa', near(-55), 'pending_confirmation', { release_at: near(18) }), g = await open(me); await g.goto(go(id)); await text(g, 'Less than a day left.'); await t.shot(g, 'after-last-day');
    await g.goto(go(id) + '?step=confirm'); await heading(g, 'Confirm your session with Vexa went ahead?'); await sql`update bookings set release_at = now() - interval '1 minute' where id = ${id}`; await job();
    await press(g, 'Confirm session'); await heading(g, 'How was your session with Vexa?'); await text(g, 'The session was confirmed automatically on');
  },
  'a month later it’s too late to review': async (t) => {
    const { open, ok, gamer, booking, near } = t, me = await gamer(), id = await booking(me, 'mirae', near(-24 * 40), 'completed', { completed_at: near(-24 * 31), coach_payout: 100, gamer_refund: 0 }), g = await open(me); await g.goto(go(id)); await heading(g, 'This session is complete'); ok(await g.getByRole('radio').count() === 0, 'no form');
  },
};
