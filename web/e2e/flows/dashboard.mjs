// The gamer dashboard and the To do page.
const heading = (p, name, level = 1) => p.getByRole('heading', { level, name }).waitFor();
const text = (p, words) => p.getByText(words).first().waitFor();
const state = (p, value) => p.context().addCookies([{ name: 'test-state', value, url: new URL(p.url()).origin }]);
const GREETING = (me) => new RegExp(`^Good (morning|afternoon|evening), ${me}$`);
const dispute = (sql, id, more = {}) => sql`insert into disputes ${sql({ booking_id: id, filed_by: 'gamer', about: 'session', reason: 'Session ended early', description: 'It ended early.', respond_by: new Date(Date.now() + 30 * 36e5), ...more })}`;
const titles = (p, where = 'main') => p.locator(`${where} h3`).allInnerTexts();

export default {
  'busy: three to do with the soonest first, one green button, and every booking once': async (t) => {
    const { open, ok, shot, fits, gamer, booking, near, sql } = t, me = await gamer();
    await booking(me, 'vexa', near(200), 'pending_payment'); await booking(me, 'mirae', near(-30), 'pending_confirmation', { release_at: near(29) });
    const moving = await booking(me, 'vexa', near(80)); await sql`insert into reschedules (booking_id, requested_by, offered, expires_at) values (${moving}, 'coach', ${[near(150), near(151)]}, ${near(44)})`;
    await booking(me, 'ghostline', near(-200), 'completed', { completed_at: near(-190) }); for (const h of [30, 60, 61, 62, 63]) await booking(me, 'kairo.gg', near(h));
    await dispute(sql, await booking(me, 'nullpoint', near(-90), 'disputed')); for (const h of [-300, -310, -320, -330]) await booking(me, 'kairo.gg', near(h), 'expired');
    const p = await open(me); await p.goto('/dashboard'); await heading(p, GREETING(me)); await heading(p, 'Recent sessions', 2);
    const all = await titles(p); ok(all.slice(0, 3).join('|') === 'Finish paying to book this time|Did the session go ahead?|Vexa asked to move this session' && all.slice(3).join('|') === 'Session with Kairo|Session ended early', all.join('|'));
    for (const words of ['1 more to do', '1 more coming up', 'S$47.70', 'No response from nullpoint yet']) await text(p, words);
    const links = await p.locator('main li a[data-entry]').evaluateAll((a) => a.map((x) => x.href)); ok(links.length === 6 && new Set(links).size === 6, `${links.length} rows`);
    const green = await p.locator('main a, main button').evaluateAll((all) => all.filter((e) => getComputedStyle(e).backgroundColor === 'rgb(34, 214, 111)').map((e) => e.textContent)); ok(green.join() === 'Continue to payment', 'green: ' + green);
    const scrolls = () => p.evaluate(() => document.documentElement.scrollHeight > innerHeight); ok(!await scrolls(), 'the page stays put'); await shot(p, 'dashboard'); await p.setViewportSize({ width: 1440, height: 700 }); ok(await scrolls(), 'a short window scrolls once'); await fits(p);
    const phone = await open(me, { phone: true }); await phone.goto('/dashboard'); await heading(phone, 'Recent sessions', 2); ok((await phone.locator('h1').boundingBox()).width > 250, 'the greeting has room'); await shot(phone, 'dashboard-phone');
    await p.getByRole('link', { name: 'View all' }).click(); await heading(p, 'To do'); await heading(p, 'How was your session with Ghostline?', 2); ok(await p.locator('main h2').count() === 4 && await p.locator('[aria-current=page]').first().innerText() === 'Dashboard', 'all four'); await fits(p); await shot(p, 'to-do');
    await p.getByRole('link', { name: 'Back to Dashboard' }).click(); await heading(p, GREETING(me));
  },
  'a session you can join comes first': async (t) => {
    const { open, ok, gamer, booking, near } = t, me = await gamer(); if (new Date().getUTCMinutes() > 57) return;
    await booking(me, 'vexa', near(200), 'pending_payment'); const id = await booking(me, 'mirae', near(0)), p = await open(me); await p.goto('/dashboard'); await heading(p, 'Your session with Mirae is on', 3);
    ok((await titles(p))[0].startsWith('Your session') && await p.getByRole('link', { name: 'Join session' }).getAttribute('href') === `/sessions/${id}/live`, 'first');
  },
  'reviews share one entry; a posted one, an old one and a settled problem leave it': async (t) => {
    const { open, ok, gamer, booking, near, sql, idOf } = t, me = await gamer(), done = (h) => ({ completed_at: near(h) });
    await booking(me, 'vexa', near(-50), 'completed', done(-49)); await booking(me, 'mirae', near(-60), 'completed', done(-59)); await booking(me, 'kairo.gg', near(-24 * 40), 'completed', done(-24 * 39));
    const posted = await booking(me, 'vexa', near(-70), 'completed', done(-69)); await sql`insert into reviews (booking_id, coach_id, gamer_id, game_id, stars) values (${posted}, ${idOf('vexa')}, ${idOf(me)}, 'valorant', 5)`;
    await dispute(sql, await booking(me, 'lumen', near(-100), 'refunded'), { status: 'resolved', outcome: 'refunded', resolved_at: near(-24) }); await dispute(sql, await booking(me, 'sable', near(-400), 'refunded'), { status: 'resolved', outcome: 'refunded', resolved_at: near(-24 * 8) });
    const p = await open(me); await p.goto('/dashboard'); await heading(p, 'How were your sessions?', 3); ok(await p.getByRole('link', { name: /^Leave a review for/ }).count() === 2, 'two open'); await text(p, 'The team has settled this.');
    const recent = await p.locator('main li a[data-entry]').allInnerTexts(); ok(recent.join() === 'Vexa,Sable,Kairo', 'recent: ' + recent);
  },
  'brand new, and nothing to do': async (t) => {
    const { open, ok, shot, fits, gamer, booking, near } = t, me = await gamer(), p = await open(me); await p.goto('/dashboard'); await heading(p, 'Book your first session', 2); ok(await p.getByRole('heading', { name: 'To do' }).count() === 0, 'one block'); ok(await p.locator('main').getByRole('link', { name: 'Browse coaches' }).filter({ visible: true }).count() === 1, 'one action'); await fits(p); await shot(p, 'dashboard-new');
    await booking(me, 'kairo.gg', near(-50), 'expired'); await p.reload(); await text(p, 'Nothing needs you right now'); await text(p, 'No sessions coming up'); await shot(p, 'dashboard-quiet');
    await p.getByRole('link', { name: 'All sessions' }).click(); await heading(p, 'My sessions'); await p.goto('/dashboard/to-do'); await text(p, 'Nothing needs you right now');
  },
  'loading and broken': async (t) => {
    const p = await t.open(await t.gamer(), { quiet: true }); await p.goto('/dashboard'); await state(p, 'slow'); await p.goto('/dashboard', { waitUntil: 'commit' }); await p.getByRole('status', { name: 'Loading your dashboard' }).waitFor(); await heading(p, 'Book your first session', 2);
    await state(p, 'down'); await p.goto('/dashboard'); await text(p, 'We couldn’t load your dashboard'); await state(p, ''); await p.getByRole('button', { name: 'Try again' }).click(); await heading(p, 'Book your first session', 2);
  },
  'a coach’s dashboard as a gamer shows nothing about coaching': async (t) => {
    const { open, ok, gamer, booking, near } = t; await booking(await gamer(), 'marlowe', near(60)); const p = await open('marlowe'); await p.goto('/dashboard'); await heading(p, 'Book your first session', 2); ok(await p.locator('main a[href^="/coach/"]').count() === 0, 'none');
  },
};
