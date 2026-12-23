// The live session, two browsers at a time. Bookings start at the next full hour and each step sets its own clock, so nothing ends by itself.
const heading = (p, name, level = 2) => p.getByRole('heading', { level, name }).waitFor();
const text = (p, words) => p.getByText(words).first().waitFor();
const button = (p, name) => p.getByRole('button', { name, exact: true });
const gone = (l) => l.waitFor({ state: 'detached' });
/** Two people in one session, `min` minutes after its start. */
async function both(t, min, coach = 'vexa', phone = false, quiet = false) {
  const { open, gamer, booking, near, minute } = t, me = await gamer(), id = await booking(me, coach, near(1)), g = await open(me, { phone, quiet }), c = await open(coach), path = `/sessions/${id}/live`;
  for (const p of [g, c]) await minute(p, id, min);
  return { me, id, g, c, path };
}
const joined = (p) => button(p, 'Mute').waitFor();
const together = async (t, ...more) => { const s = await both(t, ...more); await Promise.all([s.g.goto(s.path), s.c.goto(s.path)]); await Promise.all([joined(s.g), joined(s.c)]); await text(s.g, 'joined,'); await s.g.waitForFunction(() => !document.querySelector('main h2')); return s; };
const block = (p, ...kinds) => p.addInitScript((kinds) => { const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.unblock = () => (kinds = []); navigator.mediaDevices.getUserMedia = (w) => (kinds.some((k) => w[k]) ? Promise.reject(new DOMException('no', 'NotAllowedError')) : real(w)); }, kinds);

export default {
  'waiting before the start, then both are in, and who came when is written down': async (t) => {
    const { ok, shot, fits, sql, idOf } = t, { me, id, g, c, path } = await both(t, -7);
    await g.goto(path); await heading(g, `Session with Vexa`, 1); await heading(g, 'Waiting for Vexa'); await text(g, /^The session starts at \d\d:00 SGT\. You can chat while you wait\.$/); await joined(g); await text(g, /^You joined, /); await fits(g); await shot(g, 'live-waiting');
    await c.goto(path); await joined(c); await text(g, /^Vexa joined, /); await gone(g.getByRole('heading', { name: 'Waiting for Vexa' })); await text(c, `Session with ${me}`);
    const rows = await sql`select account_id, left_at from attendance where booking_id = ${id}`; ok(rows.length === 2 && rows.some((r) => r.account_id === idOf('vexa')) && rows.every((r) => !r.left_at), 'both recorded');
    ok((await sql`select status from bookings where id = ${id}`)[0].status === 'confirmed', 'still cancellable before the start');
  },
  'talking, muting, leaving and coming back': async (t) => {
    const { ok, shot, fits, sql } = t, { id, g, c, path } = await together(t, 12.5);
    ok((await sql`select status from bookings where id = ${id}`)[0].status === 'in_session', 'in session'); ok(/^12:\d\d \/ 60:00$/.test(await g.getByRole('timer').innerText()), 'clock'); await fits(g); await shot(g, 'live');
    await button(c, 'Mute').click(); await g.getByText('Muted:').waitFor({ state: 'attached' }); await button(c, 'Unmute').click(); await gone(g.getByText('Muted:'));
    await button(c, 'Leave').click(); await c.waitForURL(`**/coach/sessions/${id}`); await heading(g, 'Vexa left'); await text(g, /^Vexa can rejoin until \d\d:00 SGT\. The session keeps running\.$/); await text(g, /^Vexa left, /);
    await c.goto(path); await joined(c); await gone(g.getByRole('heading', { name: 'Vexa left' }));
    ok((await sql`select how from attendance where booking_id = ${id} order by joined_at`).map((r) => r.how).filter(Boolean).join() === 'left', 'left on purpose');
  },
  'a dropped connection: both are told, and it comes back by itself': async (t) => {
    const { ok, shot, sql } = t, { id, g, c } = await together(t, 36, 'vexa', false, true);   // quiet: the browser logs the broken connection
    await g.context().setOffline(true); await heading(g, 'Reconnecting…'); await text(g, /You’ll be back in the call as soon as it returns/); ok(await button(g, 'Mute').isDisabled(), 'paused'); await shot(g, 'live-reconnecting');
    await heading(c, /lost connection$/); await text(c, /lost connection, \d/); await shot(c, 'live-other-dropped'); await g.context().setOffline(false); await gone(g.getByRole('heading', { name: 'Reconnecting…' })); await gone(c.getByRole('heading', { name: /lost connection$/ })); await joined(g);
    ok((await sql`select how from attendance where booking_id = ${id} and how is not null`).map((r) => r.how).join() === 'dropped', 'a drop, not a goodbye');
  },
  'the same person on a second device takes over': async (t) => {
    const { open, minute, shot } = t, { me, id, g, path } = await together(t, 20), other = await open(me); await minute(other, id, 20);
    await other.goto(path); await joined(other); await heading(g, 'You joined on another device'); await shot(g, 'live-elsewhere'); await button(g, 'Use this one instead').click(); await joined(g); await heading(other, 'You joined on another device');
  },
  'when the call can’t connect, chat still works and it keeps trying': async (t) => {
    const { open, gamer, booking, near, minute, shot } = t, me = await gamer(), id = await booking(me, 'vexa', near(1)), p = await open(me, { quiet: true }); await minute(p, id, 5);
    await p.route('**/test-call/**', (r) => r.abort()); await p.goto(`/sessions/${id}/live`); await heading(p, 'We can’t connect the call'); await p.getByLabel('Message Vexa').fill('Still here'); await p.keyboard.press('Enter'); await text(p, 'Still here'); await shot(p, 'live-failed');
    await p.unroute('**/test-call/**'); await button(p, 'Try now').click(); await joined(p);
  },
  'who may open it, and when': async (t) => {
    const { open, ok, gamer, booking, near, minute, base } = t, me = await gamer(), id = await booking(me, 'vexa', near(1)), path = `/sessions/${id}/live`, visitor = await open(), stranger = await open('mossy'), early = await open(me);
    await visitor.goto(path); ok(visitor.url().includes('/login'), 'visitors log in first'); ok((await stranger.goto(path)).status() === 404, 'strangers'); await minute(early, id, -11); await early.goto(path); await early.waitForURL(`**/sessions/${id}`);
    for (const p of [visitor, stranger]) { const r = await p.request.get(`${base}/api/sessions/${id}`); ok([401, 404].includes(r.status()), 'state is private'); ok([401, 409].includes((await p.request.post(`${base}/api/sessions/${id}`, { data: { do: 'join' } })).status()), 'no ticket'); }
    ok((await early.request.post(`${base}/api/sessions/${id}`, { data: { do: 'join' }, headers: { 'sec-fetch-site': 'cross-site' } })).status() === 403, 'other sites');
    const cancelled = await booking(me, 'vexa', near(1), 'cancelled', { cancelled_at: new Date(), cancelled_by: 'coach' }); await early.goto(`/sessions/${cancelled}/live`); await early.waitForURL(`**/sessions/${cancelled}`); await heading(early, 'Vexa cancelled this session');
  },
  'chat: saved, linked, resent once after a bad moment, and readable afterwards': async (t) => {
    const { ok, shot, sql, fits } = t, { me, id, g, c } = await together(t, 14, 'vexa', false, true), box = g.getByLabel('Message Vexa');
    await box.fill('Here’s the replay: https://example.com/r/1?a=b.'); await g.keyboard.press('Enter'); await text(c, 'Here’s the replay:'); const a = c.getByRole('link', { name: 'https://example.com/r/1?a=b', exact: true }); ok(await a.getAttribute('rel') === 'noopener noreferrer nofollow', 'link');
    await c.getByLabel(`Message ${me}`).fill('<b>Ward</b> the enemy buff before you invade, then go.\nThat extra wave is the problem.'); await button(c, 'Send').click(); await text(g, '<b>Ward</b>'); ok(await box.inputValue() === '' && await button(g, 'Send').isDisabled(), 'cleared');
    // The message arrives but its answer gets lost: sending it again must not double it.
    await g.route('**/api/sessions/**', async (r) => { if (r.request().method() !== 'POST') return r.continue(); await r.fetch(); await r.abort(); }); await box.fill('Got it'); await button(g, 'Send').click(); await text(c, 'Got it'); await g.unroute('**/api/sessions/**');
    await g.waitForFunction(() => !document.body.innerText.includes('Sending…')); const again = button(g, 'Send again'); if (await again.count()) await again.click().catch(() => {}); await gone(again); ok(await g.getByText('Got it').count() === 1 && (await sql`select 1 from messages where booking_id = ${id} and body = 'Got it'`).length === 1, 'once');
    await g.route('**/api/sessions/**', (r) => r.abort()); await box.fill('Lost one'); await button(g, 'Send').click(); await text(g, 'Not sent.'); await shot(g, 'live-chat'); await g.unroute('**/api/sessions/**'); await button(g, 'Send again').click(); await text(c, 'Lost one');
    await box.fill('x'.repeat(2001)); await text(g, '1 character too long'); ok(await button(g, 'Send').isDisabled(), 'too long'); await box.fill(''); await fits(g);
    await sql`update bookings set status = 'pending_confirmation', ended_at = now(), release_at = now() + interval '72 hours' where id = ${id}`; await g.goto(`/sessions/${id}`); await g.getByText('Session chat').click(); await text(g, 'Got it'); await fits(g); await shot(g, 'session-chat');
  },
  'camera and shared screen, one at a time': async (t) => {
    const { ok, shot, fits, sql } = t, { me, g, c, id } = await together(t, 31);
    await button(g, 'Start camera').click(); await g.getByLabel('Your camera').waitFor(); await c.getByLabel(`${me}’s camera`).waitFor(); await shot(g, 'live-camera'); await button(g, 'Stop camera').click(); await gone(c.getByLabel(`${me}’s camera`));
    await button(c, 'Share screen').click(); await heading(c, 'You’re sharing your screen'); await g.getByLabel('Vexa’s screen').waitFor(); ok(await button(g, 'Vexa is sharing').isDisabled(), 'one at a time'); await fits(g); await shot(g, 'live-share'); await shot(c, 'live-sharing');
    await button(c, 'Stop sharing').click(); await gone(g.getByLabel('Vexa’s screen')); await button(g, 'Share screen').click(); await c.getByLabel(`${me}’s screen`).waitFor(); ok((await sql`select count(*)::int as n from attendance where booking_id = ${id}`)[0].n === 2, 'nobody left');
  },
  'on a phone: watch, chat and talk, but not share': async (t) => {
    const { ok, shot, fits } = t, { g, c } = await together(t, 31, 'kairo.gg', true);
    await text(g, 'To share your screen, join from a computer.'); ok(await button(g, 'Share screen').count() === 0, 'no button'); await shot(g, 'live-phone'); await button(c, 'Share screen').click(); await g.getByLabel('Kairo’s screen').waitFor();
    for (const line of ['Note 1: rotate to the Turtle at 2:00, not 2:30.', 'Ward the enemy buff before you invade, then go.']) { await c.getByRole('textbox').fill(line); await c.keyboard.press('Enter'); await text(g, line); }
    await shot(g, 'live-share-phone'); await fits(g); await button(c, 'Leave').click(); await heading(g, 'Kairo left'); await shot(g, 'live-left-phone'); ok(await g.evaluate(() => document.documentElement.scrollHeight <= innerHeight), 'one screen, no page scroll');
  },
  'a blocked microphone says how to fix it, and a blocked camera steps aside': async (t) => {
    const { ok, shot, fits } = t, { g, c, path } = await both(t, -5); await block(g, 'audio', 'video');
    await g.goto(path); await heading(g, 'Your browser blocked the microphone'); await text(g, 'You can still listen and chat.'); await button(g, 'Microphone blocked').waitFor(); await fits(g); await shot(g, 'live-blocked'); await g.getByLabel('Message Vexa').fill('No sound from me yet'); await g.keyboard.press('Enter'); await c.goto(path); await text(c, 'No sound from me yet');
    await button(g, 'Start camera').click(); await heading(g, 'Your browser blocked the camera'); await button(g, 'Not now').click(); await heading(g, 'Your browser blocked the microphone');
    await g.evaluate(() => window.unblock()); await button(g, 'Try again').click(); await joined(g); ok(await g.getByRole('alert').filter({ hasText: 'blocked' }).count() === 0, 'cleared');
  },
  'reminders near the end, then it ends by itself for both': async (t) => {
    const { ok, shot, fits, minute, sql } = t, { me, id, g, c } = await together(t, 50.2, 'kairo.gg');
    await text(g, /^Session ends in 10 minutes, at \d\d:00 SGT$/); await fits(g); await shot(g, 'live-banner'); await minute(g, id, 55.2); await minute(c, id, 55.2); await Promise.all([g.reload(), c.reload()]); await text(g, /^Session ends in 5 minutes/); await minute(g, id, 59.2); await g.reload(); await text(g, 'Session ends in 1 minute');
    for (const p of [g, c]) await minute(p, id, 59.95); await Promise.all([g.reload(), c.reload()]); await heading(g, 'The session has ended', 1); await heading(c, 'The session has ended', 1); await text(g, /ended at \d\d:00 SGT\. Did it go ahead\?$/); await text(g, 'Kairo is paid automatically on');
    ok((await g.getByRole('link', { name: 'Confirm session' }).getAttribute('href')).startsWith(`/sessions/${id}`) && await g.getByRole('link', { name: 'Report a problem' }).getAttribute('href') === `/sessions/${id}/report`, 'ways on'); await fits(g); await shot(g, 'live-ended');
    await text(c, /You’re paid ₱1,628\.00 when .* confirms, or automatically after 72 hours/); ok(await c.getByText('1,961').count() === 0, 'never the total'); await shot(c, 'live-ended-coach'); await c.getByRole('link', { name: 'View session' }).click(); await heading(c, `Waiting for ${me} to confirm`);
    const [b] = await sql`select ended_at = starts_at + interval '1 hour' as on_time from bookings where id = ${id}`; ok(b.on_time, 'on the hour');
  },
  'ending early takes both': async (t) => {
    const { ok, shot, fits, sql, job } = t, { me, id, g, c } = await together(t, 42);
    await button(g, 'End session').click(); await text(g, 'Vexa will be asked to agree. It ends only when you both do.'); await shot(g, 'live-end-confirm'); await button(g, 'Keep going').click(); await joined(g);
    await button(g, 'End session').click(); await button(g, 'End session').click(); await text(g, 'Waiting for Vexa to agree to end'); await text(c, `${me} wants to end the session`); await fits(c); await shot(c, 'live-end-asked'); await button(g, 'Withdraw').click(); await gone(c.getByText('wants to end the session'));
    await button(c, 'End session').click(); await button(c, 'End session').click(); await button(g, 'Keep going').click(); await gone(c.getByText('to agree to end')); await button(c, 'End session').click(); await button(c, 'End session').click(); await button(g, 'End now').click();
    await heading(g, 'The session has ended', 1); await heading(c, 'The session has ended', 1); await text(g, /ended at \d\d:4[23] SGT/); await job(); ok((await sql`select closed_at from calls where booking_id = ${id}`)[0].closed_at, 'the call is shut');
    ok((await sql`select 1 from emails where dedupe_key = ${'session_ended:' + id}`).length === 1, 'one email');
  },
  'a coach who never comes can be reported after 15 minutes; a gamer who never comes, afterwards': async (t) => {
    const { ok, shot, fits, minute, sql } = t, { me, id, g, c, path } = await both(t, 14);
    await g.goto(path); await heading(g, 'Vexa hasn’t joined yet'); await joined(g); ok(await g.getByRole('link', { name: 'Report a no-show' }).count() === 0, 'not yet'); await button(g, 'End session').click(); await text(g, 'You can’t end the session yet'); await button(g, 'Close').click();
    await minute(g, id, 16); await g.reload(); await heading(g, 'Vexa hasn’t joined'); ok(await g.getByRole('link', { name: 'Report a no-show' }).getAttribute('href') === `/sessions/${id}/report?reason=no-show`, 'reason chosen'); await fits(g); await shot(g, 'live-no-show'); await joined(g);
    // Once a report is filed the session closes for whoever is still there.
    await sql`update bookings set status = 'disputed' where id = ${id}`; await g.waitForURL(`**/sessions/${id}`, { timeout: 12000 }); await heading(g, 'A problem was reported');
    const other = await both(t, 16, 'mirae'); await other.c.goto(other.path); await heading(other.c, /hasn’t joined$/); await text(other.c, 'You’d be paid half your price'); ok(await other.c.getByRole('link', { name: 'Report a no-show' }).count() === 0, 'no button for coaches'); await shot(other.c, 'live-coach-waiting');
  },
};
