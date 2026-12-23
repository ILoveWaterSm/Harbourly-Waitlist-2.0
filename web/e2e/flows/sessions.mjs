// Session lists, session detail before the session, and cancelling.
const heading = (p, name, level = 1) => p.getByRole('heading', { level, name }).waitFor();
const text = (p, words) => p.getByText(words).first().waitFor();
const gone = async ({ ok }, p, name, role = 'link') => ok(await p.getByRole(role, { name, exact: true }).count() === 0, `no "${name}"`);
const state = (p, value) => p.context().addCookies([{ name: 'test-state', value, url: new URL(p.url()).origin }]);
const go = (id, role) => `${role === 'coach' ? '/coach' : ''}/sessions/${id}`;

export default {
  'My sessions: upcoming soonest first, past newest first, and a row opens the session': async (t) => {
    const { open, ok, shot, fits, gamer, booking, near, sql } = t, me = await gamer();
    const later = await booking(me, 'vexa', near(90)), soon = await booking(me, 'kairo.gg', near(60)); await booking(me, 'mirae', near(-30), 'pending_confirmation', { release_at: near(40) }); await booking(me, 'ghostline', near(-60), 'completed'); await booking(me, 'kairo.gg', near(-90), 'expired');
    await sql`insert into reschedules (booking_id, requested_by, offered, expires_at) values (${later}, 'coach', ${[near(100)]}, now() + interval '20 hours')`;
    const p = await open(me); await p.goto('/sessions'); await heading(p, 'My sessions'); await heading(p, 'Past', 2);
    const hrefs = await p.locator('main li a').evaluateAll((a) => a.map((x) => x.getAttribute('href'))); ok(hrefs.length === 5 && hrefs[0] === go(soon) && hrefs[1] === go(later), 'order: ' + hrefs);
    for (const words of ['Reschedule requested', 'Pending confirmation', 'Completed', 'Expired']) await text(p, words);
    await fits(p); await shot(p, 'sessions'); await p.locator('main li').first().click({ position: { x: 5, y: 5 } }); await heading(p, 'Session with Kairo'); await p.getByRole('link', { name: 'Back to My sessions' }).click(); await heading(p, 'My sessions');
    const phone = await open(me, { phone: true }); await phone.goto('/sessions'); await heading(phone, 'Past', 2); await shot(phone, 'sessions-phone');
  },
  'a coach sees their own list, twenty past at a time; a gamer has none to see': async (t) => {
    const { open, ok, sql, idOf } = t, p = await open('vexa'); await p.goto('/coach/sessions'); await heading(p, 'Coach sessions');
    const [{ n }] = await sql`select count(*)::int as n from bookings where coach_id = ${idOf('vexa')} and status not in ('pending_payment', 'expired', 'confirmed', 'in_session')`, past = p.locator('#past li');
    ok(n > 20 && await past.count() === 20, 'twenty'); await p.getByRole('button', { name: 'Load more' }).click(); await p.waitForFunction((n) => document.querySelectorAll('#past li').length >= n, Math.min(40, n));
    const g = await open(await t.gamer()); await g.goto('/coach/sessions'); await g.waitForURL((u) => u.pathname !== '/coach/sessions');
  },
  'empty, loading and broken lists': async (t) => {
    const { open, ok, shot, gamer, booking, near } = t, me = await gamer(), p = await open(me, { quiet: true });
    await p.goto('/sessions'); await heading(p, 'No sessions yet', 2); await shot(p, 'sessions-empty'); ok(await p.locator('main').getByRole('link', { name: 'Browse coaches' }).isVisible(), 'a way on');
    await booking(me, 'kairo.gg', near(60)); await state(p, 'slow'); await p.goto('/sessions', { waitUntil: 'commit' }); await p.getByRole('status', { name: 'Loading sessions' }).waitFor(); await p.getByRole('link', { name: 'Kairo' }).waitFor();
    await state(p, 'down'); await p.goto('/sessions'); await text(p, 'We couldn’t load your sessions'); await state(p, ''); await p.getByRole('button', { name: 'Try again' }).click(); await p.getByRole('link', { name: 'Kairo' }).waitFor();
  },
  'nobody else can open a session, and each side only in its own place': async (t) => {
    const { open, ok, gamer, booking, near } = t, me = await gamer(), id = await booking(me, 'vexa', near(60)), visitor = await open();
    await visitor.goto(go(id)); ok(visitor.url().includes('/login'), 'visitors log in first');
    const held = await booking(me, 'vexa', near(61), 'pending_payment');
    for (const [who, path] of [['mossy', go(id)], ['mossy', go(id, 'coach')], ['vexa', go(id)], [me, go(id, 'coach')], ['vexa', go(held, 'coach')], [me, '/sessions/nonsense']]) { const p = await open(who); ok((await p.goto(path)).status() === 404, `${who} at ${path}`); }
  },
  'upcoming, more than a day away: what the gamer sees, then cancelling for everything': async (t) => {
    const { open, ok, shot, fits, gamer, booking, near, sql, job } = t, me = await gamer(), id = await booking(me, 'kairo.gg', near(60)), p = await open(me);
    await p.goto(go(id)); await heading(p, 'Session with Kairo'); await heading(p, 'Join opens 10 minutes before the start', 2);
    for (const words of ['reminder 24 hours and 1 hour before', 'Request a new time until', '24 hours before the session', /Cancel for a full refund of ₱1,961\.00 until .*After that, ₱925\.00 is refunded/, 'Charged in PHP. Your bank converted it to SGD.', 'Kairo is paid once you confirm']) await text(p, words);
    ok(await p.getByRole('button', { name: 'Join session' }).isDisabled(), 'not yet'); ok(/^Opens in \d+(h| days)/.test(await p.getByText(/^Opens in/).innerText()), 'countdown'); await fits(p); await shot(p, 'session-upcoming');
    await p.getByRole('link', { name: 'Cancel booking' }).click(); await heading(p, 'Cancel your session with Kairo?', 2); await text(p, 'You get everything back.'); await text(p, 'You get back'); ok(await p.getByText('₱1,961.00').count() >= 2, 'the amount'); await fits(p); await shot(p, 'session-cancel');
    await p.getByRole('link', { name: 'Keep booking' }).click(); await heading(p, 'Join opens 10 minutes before the start', 2); await p.getByRole('link', { name: 'Cancel booking' }).click(); await p.getByRole('button', { name: 'Cancel booking' }).click();
    await heading(p, 'You cancelled this session', 2); await job(); await p.reload(); await text(p, /₱1,961\.00 was refunded on/); await fits(p); await shot(p, 'session-cancelled'); await gone(t, p, 'Cancel booking');
    ok((await sql`select r.amount from standin.refunds r join transfers f on f.id = r.id where f.booking_id = ${id}`)[0].amount === 196100, 'sent by the provider');
    const c = await open('kairo.gg'); await c.goto(go(id, 'coach')); await heading(c, `${me} cancelled this session`, 2); ok(await c.getByText('1,961').count() === 0, 'never the total'); await shot(c, 'session-cancelled-coach');
  },
  'under a day away, on a phone: no new time, still a full refund': async (t) => {
    const { open, shot, fits, gamer, booking, near } = t, me = await gamer(), id = await booking(me, 'vexa', near(5)), p = await open(me, { phone: true });
    await p.goto(go(id)); await heading(p, /^Starts (today|tomorrow) at \d\d:00 SGT$/, 2); await text(p, 'New times closed 24 hours before the session'); await text(p, 'reminder 1 hour before'); await gone(t, p, 'Request a new time'); await fits(p); await shot(p, 'session-soon-phone');
    await p.goto(go(id) + '?step=move'); await heading(p, /^Starts/, 2);          // a typed address opens nothing that's closed
  },
  'inside the last hour: half, said first and refunded exactly': async (t) => {
    const { open, ok, shot, gamer, booking, near, sql } = t, me = await gamer(), id = await booking(me, 'vexa', near(1)), p = await open(me);
    await p.goto(go(id)); await text(p, 'You can still cancel, with S$22.50 refunded.'); await p.getByRole('link', { name: 'Cancel booking' }).click(); await text(p, 'Half of Vexa’s price'); await text(p, 'Platform fee, not refundable'); await shot(p, 'session-cancel-late');
    await p.getByRole('button', { name: 'Cancel booking' }).click(); await heading(p, 'You cancelled this session', 2); await text(p, /S\$22\.50 (is being|was) refunded/);
    ok((await sql`select kind, amount from transfers where booking_id = ${id} order by kind desc`).map((r) => r.kind + r.amount).join() === 'refund2250,payout1980', 'both amounts');
    const c = await open('vexa'); await c.goto(go(id, 'coach')); await text(c, 'you’re paid S$19.80');
  },
  'the last hour starting while the page is open shows the new amount instead of cancelling': async (t) => {
    const { open, ok, gamer, booking, near, sql } = t, me = await gamer(), id = await booking(me, 'vexa', near(6)), p = await open(me);
    await p.goto(go(id) + '?step=cancel'); await text(p, 'You get everything back.'); await t.startAt(id, near(1)); await p.getByRole('button', { name: 'Cancel booking' }).click();
    await text(p, 'the refund has changed'); await text(p, 'Half of Vexa’s price'); ok((await sql`select status from bookings where id = ${id}`)[0].status === 'confirmed', 'not cancelled');
  },
  'the coach’s view, and cancelling as the coach': async (t) => {
    const { open, ok, shot, fits, gamer, booking, near } = t, me = await gamer(), id = await booking(me, 'kairo.gg', near(8)), p = await open('kairo.gg');
    await p.goto(go(id, 'coach')); await heading(p, `Session with ${me}`); for (const words of ['Commission (12%)', '₱1,628.00', 'Singapore, same time as you', 'refunded in full.']) await text(p, words); ok(await p.getByText('1,961').count() === 0, 'never the total'); await fits(p); await shot(p, 'session-coach');
    await p.getByRole('link', { name: 'Cancel booking' }).click(); await text(p, 'it counts like not showing up'); await fits(p); await shot(p, 'session-coach-cancel'); await p.getByRole('button', { name: 'Cancel booking' }).click(); await heading(p, 'You cancelled this session', 2);
    const g = await open(me); await g.goto(go(id)); await heading(g, 'Kairo cancelled this session', 2); await text(g, 'You get a full refund, including the platform fee.'); await text(g, /₱1,961\.00 (is being|was) refunded/);
  },
  'join opens ten minutes before': async (t) => {
    const { open, ok, gamer, booking, near, shot } = t, me = await gamer(), id = await booking(me, 'vexa', near(0)), p = await open(me);
    if (new Date().getUTCMinutes() > 57) return;                                        // the hour would end under us
    await p.goto(go(id)); await heading(p, /^Your session is on until/, 2); ok(await p.getByRole('link', { name: 'Join session' }).getAttribute('href') === `/sessions/${id}/live`, 'join'); await gone(t, p, 'Cancel booking'); await shot(p, 'session-join');
  },
  'awaiting payment, then running out': async (t) => {
    const { open, ok, shot, gamer, booking, near, sql } = t, me = await gamer(), id = await booking(me, 'vexa', near(70), 'pending_payment'), p = await open(me);
    await p.goto(go(id)); await heading(p, 'Finish paying to book this time', 2); ok(await p.getByRole('link', { name: 'Continue to payment' }).getAttribute('href') === `/checkout/${id}`, 'pay'); await text(p, 'Not paid yet.'); await shot(p, 'session-unpaid');
    await sql`update bookings set hold_expires_at = now() where id = ${id}`; await p.reload(); await heading(p, 'This booking wasn’t paid in time', 2); await text(p, 'You weren’t charged.'); await shot(p, 'session-expired');
  },
  'later states read plainly, for both': async (t) => {
    const { open, gamer, booking, near } = t, me = await gamer(), g = await open(me), c = await open('vexa');
    for (const [status, more, mine, theirs] of [
      ['in_session', {}, /^Your session is on until/, /^Your session is on until/], ['pending_confirmation', { release_at: near(40) }, 'Did the session go ahead?', `Waiting for ${me} to confirm`], ['completed', { coach_payout: 3960, gamer_refund: 0, completed_at: near(-1) }, 'How was your session with Vexa?', 'Your payout of S$39.60 is on its way'],
      ['disputed', {}, 'A problem was reported', 'A problem was reported'], ['refunded', { gamer_refund: 4770, coach_payout: 0 }, 'The problem is settled', 'The problem is settled'], ['split', { gamer_refund: 2250, coach_payout: 1980 }, 'The problem is settled', 'The problem is settled'],
    ]) { const id = await booking(me, 'vexa', near(status === 'in_session' ? 0 : -30), status, more); await g.goto(go(id)); await heading(g, mine, 2); await c.goto(go(id, 'coach')); await heading(c, theirs, 2); }
  },
};
