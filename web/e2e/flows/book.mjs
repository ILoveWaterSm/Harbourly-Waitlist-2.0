// Pick a slot. Someone holds one time at once, so each step that holds uses its own gamer.
const state = (p, value) => p.context().addCookies([{ name: 'test-state', value, url: new URL(p.url()).origin }]);
const has = (p, text) => p.getByText(text).first().isVisible();
const go = async (p, path) => { await p.goto(`/coaches/${path}`); await p.getByRole('heading', { name: 'Choose a time' }).waitFor(); };
const next = (p) => p.getByRole('button', { name: 'Continue to checkout' });
const later = async (p, n) => { for (let i = 0; i < n; i++) await p.getByRole('button', { name: 'Later times' }).click(); };
const when = async (p) => (await p.locator('dt', { hasText: 'Time' }).locator('..').locator('dd').innerText()).trim();
const held = async (sql, id) => (await sql`select * from bookings where gamer_id = ${id} order by created_at desc limit 1`)[0];

export default {
  'choose a game and a time, then hold it': async ({ open, ok, shot, fits, sql, idOf }) => {
    const p = await open('mossy'); await go(p, 'kairo.gg/book');
    ok(await p.title() === 'Book a session with Kairo | Harbourly', 'title'); ok(await next(p).isDisabled() && await has(p, 'Choose a time to continue.') && await has(p, 'Not chosen yet'), 'nothing chosen yet');
    ok(await p.getByLabel('Mobile Legends').isChecked() && await has(p, '≈ S$43') && await has(p, '(₱1,850)'), 'cheapest game first, both prices');
    ok(await has(p, 'Plus a 6% platform fee, shown at checkout.') && await has(p, 'Times in SGT'), 'fee and zone'); await fits(p);
    await p.getByLabel('Call of Duty: Mobile').check(); ok(await has(p, '(₱2,100)'), 'price follows the game');
    ok(await p.getByRole('button', { name: 'Earlier times' }).isDisabled(), 'nothing before today'); await later(p, 1);
    const t = p.getByRole('radio', { name: /20:00$/ }).first(); await t.check(); ok(/^\w{3} \d+ \w{3}, 20:00–21:00 SGT$/.test(await when(p)), 'time: ' + await when(p));
    await fits(p); await shot(p, 'book'); ok(await has(p, 'We’ll hold this time for 30 minutes while you pay. Nothing is charged yet.'), 'what happens');
    await later(p, 1); ok(await next(p).isEnabled(), 'the choice stays while looking at other weeks');
    const chosen = await when(p); await next(p).click(); await p.waitForURL('**/checkout/*'); await p.getByText(chosen).waitFor();
    const b = await held(sql, idOf('mossy')); ok(b.status === 'pending_payment' && b.game_id === 'cod-mobile' && b.total === 222600, 'held at the price shown');
    // Coming back while holding, then choosing another time.
    await go(p, 'kairo.gg/book'); await p.getByText('You’re holding').waitFor(); await shot(p, 'book-holding');
    await later(p, 2); await p.getByRole('radio', { name: /20:00$/ }).first().check(); await next(p).click(); await p.waitForURL((u) => /checkout/.test(u) && !u.href.includes(b.id));
    ok((await sql`select status from bookings where id = ${b.id}`)[0].status === 'expired', 'the first is let go');
  },
  'one game, own currency; a game chosen on the profile': async ({ open, ok }) => {
    const p = await open('snapking'); await go(p, 'vexa/book');
    ok(await p.getByRole('heading', { name: 'Choose a game' }).count() === 0 && await has(p, 'S$45') && !await p.getByText('≈').count(), 'no game choice, exact price');
    await go(p, 'kairo.gg/book?game=cod-mobile'); ok(await p.getByLabel('Call of Duty: Mobile').isChecked(), 'carried over');
    await go(p, 'kairo.gg/book?game=chess&at=banana'); ok(await p.getByLabel('Mobile Legends').isChecked(), 'nonsense is ignored');
  },
  'logged out: log in, and the choice is still there': async ({ open, ok, shot, fits, sql, idOf }) => {
    const p = await open(); await go(p, 'kairo.gg/book?game=cod-mobile'); await later(p, 3); await p.getByRole('radio', { name: /21:00$/ }).first().check();
    const chosen = await when(p); ok(await has(p, 'We’ll bring you back to this time'), 'says so'); await fits(p); await shot(p, 'book-guest');
    const signup = new URL(await p.getByRole('main').getByRole('link', { name: 'Sign up' }).getAttribute('href'), 'http://x').searchParams.get('next'); ok(/game=cod-mobile&at=/.test(signup), 'signing up carries it too');
    await p.getByRole('button', { name: 'Log in to continue' }).click(); await p.getByRole('heading', { name: 'Log in to book with Kairo' }).waitFor();
    await p.getByLabel('Email').fill('laneghost@example.com'); await p.getByLabel('Password', { exact: true }).fill('harbour-test-1'); await p.getByRole('button', { name: 'Log in', exact: true }).click();
    await p.getByText('You’re logged in, and your choice is still here').waitFor(); ok(await when(p) === chosen.replace('SGT', 'PHT') && await p.getByLabel('Call of Duty: Mobile').isChecked(), 'same time and game'); await shot(p, 'book-returning');
    await next(p).click(); await p.waitForURL('**/checkout/*'); ok((await held(sql, idOf('laneghost'))).game_id === 'cod-mobile', 'held');
  },
  'two people, one time: the second is told, and picks another': async ({ open, ok, shot }) => {
    const a = await open('pixelpat'), b = await open('tofubao');
    for (const p of [a, b]) { await go(p, 'rookcs/book'); await later(p, 2); await p.getByRole('radio', { name: /22:00$/ }).first().check(); }
    const lost = (await when(b)).replace('–23:00', ''); await next(a).click(); await a.waitForURL('**/checkout/*'); await next(b).click();
    await b.getByText('That time was just booked').waitFor(); await b.getByText(`${lost} is no longer free. Choose another time.`).waitFor(); await shot(b, 'book-taken');
    ok(await next(b).isDisabled() && await has(b, 'Not chosen yet'), 'the choice is cleared'); await b.getByRole('radio', { name: /23:00$/ }).first().check();
    await next(b).click(); await b.waitForURL('**/checkout/*');
  },
  'nothing free this week, or at all': async ({ open, shot, fits, sql, idOf }) => {
    const p = await open('snapking'), id = idOf('orin.cs'), hours = await sql`select * from availability where coach_id = ${id}`, all = await sql`select generate_series(date_trunc('hour', now()), now() + interval '8 days', '1 hour') as t`;
    const [b] = await sql`select id from bookings where coach_id = ${id} limit 1`;
    await sql`insert into taken_hours select ${id}, t, ${b.id}, 'offer' from unnest(${all.map((r) => r.t)}::timestamptz[]) t`;
    await go(p, 'orin.cs/book'); await p.getByText('Orin has no free times this week').waitFor(); await p.getByText(/The next free time is \w{3} \d+ \w{3}, \d\d:00 SGT/).waitFor(); await fits(p); await shot(p, 'book-none');
    await p.getByRole('button', { name: 'Go to next week' }).click(); await p.getByRole('radio').first().waitFor();
    await sql`delete from availability where coach_id = ${id}`; await p.goto('/coaches/orin.cs/book'); await p.getByText('Orin has no free times in the next 4 weeks').waitFor();
    await sql`insert into availability ${sql(hours)}`; await sql`delete from taken_hours where coach_id = ${id} and reason = 'offer'`;
  },
  'phone not verified: verify it here, then continue': async ({ open, ok, shot, fits, sql, idOf }) => {
    const id = idOf('fivestack'), [{ phone }] = await sql`update accounts set phone_verified_at = null where id = ${id} returning phone`;
    const p = await open('fivestack'); await go(p, 'hanabi.vlr/book'); await p.getByText('Verify your phone to book').waitFor(); ok(await next(p).count() === 0, 'no way past');
    await p.getByRole('button', { name: 'Text me a code' }).click(); await p.getByLabel('Digit 1').waitFor(); await fits(p); await shot(p, 'book-phone');
    const [{ code }] = await sql`select code from standin.phone_codes where phone = ${phone}`; await p.getByLabel('Digit 1').focus(); await p.keyboard.type(code === '111111' ? '222222' : '111111'); await p.getByText('That code doesn’t match').waitFor();
    await p.getByLabel('Digit 1').focus(); await p.keyboard.type(code); await next(p).waitFor();
  },
  'your own profile and unknown coaches can’t be booked': async ({ open, ok }) => {
    const p = await open('kairo.gg'); await p.goto('/coaches/kairo.gg/book'); await p.waitForURL('**/coaches/kairo.gg'); ok((await p.goto('/coaches/nobody/book')).status() === 404, '404');
  },
  'loading, then an error that can be retried': async ({ open, shot }) => {
    const p = await open('snapking'); await p.goto('/coaches'); await state(p, 'slow');
    await p.goto('/coaches/vexa/book', { waitUntil: 'commit' }); await p.getByRole('status', { name: 'Loading times' }).waitFor(); await shot(p, 'book-loading'); await p.getByRole('radio').first().waitFor();
    await state(p, 'down'); await p.reload(); await p.getByText('We couldn’t load Vexa’s times').waitFor(); await state(p, 'ok'); await p.getByRole('button', { name: 'Try again' }).click(); await p.getByRole('radio').first().waitFor();
  },
  'phone, with the keyboard': async ({ open, ok, shot }) => {
    const p = await open('snapking', { phone: true }); await go(p, 'kairo.gg/book'); await later(p, 1); const from = p.getByRole('radio', { name: /, 19:00$/ }).first(); await from.waitFor();
    // Usually 20:00, but another step may be holding that hour.
    const all = p.getByRole('radio'), at = await all.evaluateAll((r) => r.findIndex((x) => /, 19:00$/.test(x.getAttribute('aria-label') ?? x.labels?.[0]?.innerText ?? ''))); ok(at >= 0, 'found 19:00');
    const [hour] = await all.nth(at + 1).evaluate((x) => /\d\d:00$/.exec(x.getAttribute('aria-label') ?? x.labels[0].innerText));
    await from.focus(); await p.keyboard.press('Space'); await p.keyboard.press('ArrowRight'); for (let i = 0; i < 50 && !(await when(p)).includes(`${hour}–`); i++) await p.waitForTimeout(50);
    ok((await when(p)).includes(`${hour}–`), `arrows move between times: ${hour}, not ${await when(p)}`); await shot(p, 'book-phone-size');
  },
};
