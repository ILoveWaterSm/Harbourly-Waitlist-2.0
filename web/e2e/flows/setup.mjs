import { createHash } from 'node:crypto';
const heading = (p, name) => p.getByRole('heading', { level: 1, name }).waitFor();
const handle = () => `t${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
const number = () => '8' + String(Math.floor(Math.random() * 1e7)).padStart(7, '1').replace(/0000$/, '1234');
const finish = (p) => p.getByRole('button', { name: 'Finish setting up' }).click();

async function fill(p, { username = handle(), year = '1999', country = 'SG', terms = true, role } = {}) {
  await p.getByLabel('First name').fill('Sam'); await p.getByLabel('Last name').fill('Tan'); await p.getByLabel('Username').fill(username);
  await p.getByLabel('Day').fill('14'); await p.getByLabel('Month').selectOption('3'); await p.getByLabel('Year').fill(year);
  await p.getByLabel('Country you live in').selectOption(country);
  if (role) await p.getByLabel(role).check();
  if (terms) await p.getByLabel(/I agree/).check();
  return username;
}
const codeFor = async (sql, phone) => (await sql`select code from standin.phone_codes where phone = ${phone}`)[0]?.code;
async function prove(p, sql, dial = '+65') {
  const local = number(); await p.getByLabel('Phone number').fill(local); await p.getByRole('button', { name: 'Send code' }).click();
  await p.getByLabel('Digit 1').waitFor(); await p.getByLabel('Digit 1').focus(); await p.keyboard.type(await codeFor(sql, dial + local));
  await p.getByText('is verified').waitFor(); return dial + local;
}
const start = async ({ open, newcomer, logIn }, next, options) => { const u = await newcomer(), p = await open(null, options); await logIn(p, u.email, next); await p.waitForURL('**/signup/details**'); return [p, u]; };
const accountOf = async (sql, id) => (await sql`select * from accounts where id = ${id}`)[0];

export default {
  'every missing thing is named, what was typed stays, and it ends on the dashboard': async (t) => {
    const { ok, shot, fits, sql } = t, [p, u] = await start(t);
    ok(await p.getByRole('main').locator('..').locator('..').getByRole('link', { name: 'Log in' }).count() === 0 && await p.getByRole('button', { name: 'Sign out' }).isVisible(), 'top bar offers only a way out');
    await fits(p); await shot(p, 'details'); await finish(p);
    for (const words of ['Enter your first name', 'Enter your last name', 'Choose a username', 'Enter the day, month and year', 'Choose the country', 'Verify your phone number', 'Accept the terms']) await p.getByText(words).first().waitFor();
    await fits(p); await shot(p, 'details-problems');
    await fill(p, { username: 'SnapKing' }); ok(await p.locator('form [aria-invalid]').count() === 1, 'problems go as they are fixed, leaving only the phone'); await prove(p, sql); await shot(p, 'details-filled'); await finish(p);
    await p.getByText('snapking is taken').waitFor(); ok(await p.getByLabel('Year').inputValue() === '1999' && await p.getByLabel(/I agree/).isChecked(), 'the rest stays');
    const mine = handle(); await p.getByLabel('Username').fill('@' + mine.toUpperCase()); await finish(p);
    await p.waitForURL('**/dashboard'); await heading(p, new RegExp(`^Good .*, ${mine}$`));
    const a = await accountOf(sql, u.id);
    ok(a.username === mine && a.country === 'SG' && a.currency === 'SGD' && a.time_zone === 'Asia/Singapore' && a.phone_verified_at && a.terms_version && a.terms_accepted_at, 'account row');
    ok((await sql`select 1 from phone_checks where user_id = ${u.id}`).length === 0, 'the proven number is used up');
    await p.goto('/signup/details'); await p.waitForURL('**/dashboard');
  },
  'under 18 is stopped, and nothing is saved': async (t) => {
    const { ok, sql, shot } = t, [p, u] = await start(t);
    await fill(p, { year: String(new Date().getFullYear() - 17) }); await finish(p);
    await heading(p, 'You need to be 18 or older to use Harbourly.'); await shot(p, 'details-age'); ok(!(await accountOf(sql, u.id)), 'no account');
    await p.goto('/dashboard'); await p.waitForURL('**/signup/details**'); await p.goto('/coach/apply'); await p.waitForURL('**/signup/details**');
  },
  'a country we don’t serve is stopped, and can be corrected': async (t) => {
    const { ok, sql } = t, [p, u] = await start(t);
    await fill(p, { country: 'other' }); await finish(p); await heading(p, 'Harbourly isn’t available in your country yet.'); ok(!(await accountOf(sql, u.id)), 'no account');
    await p.getByRole('button', { name: 'Choose another country' }).click(); ok(await p.getByLabel('First name').inputValue() === 'Sam', 'kept');
  },
  'a coach goes to the application': async (t) => {
    const { sql } = t, [p] = await start(t);
    await fill(p, { country: 'MY', role: 'I want to coach' }); await prove(p, sql, '+60'); await finish(p); await p.waitForURL('**/coach/apply'); await heading(p, 'Become a coach');
  },
  'where coaching isn’t available they are told, and go to the dashboard': async (t) => {
    const { sql, shot } = t, [q] = await start(t);
    await fill(q, { country: 'ID', role: 'I want to coach' }); await q.getByText('Coaching isn’t available in Indonesia yet.').waitFor(); await q.getByText('You can still book sessions as a gamer.').waitFor();
    await shot(q, 'details-no-coaching'); await prove(q, sql, '+62'); await finish(q); await q.waitForURL('**/dashboard');
  },
  'the code: typing, wrong, pasting, arrows, Backspace, letters, sending again, changing number': async (t) => {
    const { ok, sql, shot } = t, [p, u] = await start(t, '/dashboard', { phone: true }), noWait = () => sql`delete from attempts where key = ${'codeGap:' + createHash('sha256').update(u.id).digest('base64url')}`;
    await p.getByLabel('Country you live in').selectOption('SG'); await shot(p, 'details-phone');
    const field = p.getByLabel('Phone number'), send = () => p.getByRole('button', { name: 'Send code' }).click(), box = (n) => p.getByLabel(`Digit ${n}`), all = async () => (await Promise.all([1, 2, 3, 4, 5, 6].map((n) => box(n).inputValue()))).join('');
    await field.fill('12'); await send(); await p.getByText('Check that number').waitFor();
    await field.fill('91230000'); await send(); await p.getByText('We can’t text that number').waitFor();
    await noWait(); await p.clock.install();
    const local = number(); await field.fill(local); await field.press('Enter'); await p.getByText(`Enter the code we sent to +65 ${local.slice(0, 4)} ${local.slice(4)}`).waitFor();
    ok(await box(1).getAttribute('autocomplete') === 'one-time-code' && await box(1).getAttribute('inputmode') === 'numeric', 'phone hints');
    await box(1).focus(); await p.keyboard.type('1a2 3'); ok(await all() === '123', 'only digits land');
    await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); ok(await box(2).evaluate((e) => e === document.activeElement), 'arrows');
    await box(4).focus(); await p.keyboard.press('Backspace'); ok(await all() === '12', 'Backspace goes back and clears'); await p.keyboard.press('Backspace');
    const code = await codeFor(sql, '+65' + local), wrong = code === '111111' ? '222222' : '111111';
    const paste = (text) => box(1).evaluate((e, text) => { const d = new DataTransfer(); d.setData('text', text); e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, text);
    await paste(wrong); await p.getByText('That code doesn’t match').waitFor(); await shot(p, 'code-wrong-phone'); ok(await box(6).evaluate((e) => e.getBoundingClientRect().right <= e.closest('form').getBoundingClientRect().right), 'the boxes fit');
    await p.clock.fastForward(31_000); await noWait();
    await p.getByRole('button', { name: 'Send another code' }).click(); await p.getByText('Sent. It can take a minute').waitFor();
    await box(1).evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, await codeFor(sql, '+65' + local)); // the phone's own suggestion
    await p.getByText('is verified').waitFor(); await p.reload(); await p.getByText('is verified').waitFor();
    await p.getByRole('button', { name: 'Change' }).click(); await field.waitFor();
  },
  'a second code has to wait': async (t) => {
    const [p] = await start(t);
    await p.getByLabel('Country you live in').selectOption('SG'); const local = number();
    await p.getByLabel('Phone number').fill(local); await p.getByRole('button', { name: 'Send code' }).click(); await p.getByLabel('Digit 1').waitFor();
    await p.getByRole('button', { name: 'Change number' }).click(); await p.getByRole('button', { name: 'Send code' }).click(); await p.getByText('We texted you a moment ago').waitFor();
  },
  'guessing codes stops after five, even if the next one is right': async (t) => {
    const { sql } = t, [p, u] = await start(t);
    await p.getByLabel('Country you live in').selectOption('SG'); const local = number();
    await p.getByLabel('Phone number').fill(local); await p.getByRole('button', { name: 'Send code' }).click(); await p.getByLabel('Digit 1').waitFor();
    const real = await codeFor(sql, '+65' + local), wrong = real === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) { const done = p.waitForResponse((r) => r.request().method() === 'POST'); await p.getByLabel('Digit 1').focus(); await p.keyboard.type(wrong); await done; await p.getByText('That code doesn’t match').waitFor(); await p.getByText('Checking the code').waitFor({ state: 'detached' }); }
    await p.getByLabel('Digit 1').focus(); await p.keyboard.type(real); await p.getByText('Too many wrong codes').waitFor(); // even the right one
    if ((await sql`select 1 from phone_checks where user_id = ${u.id} and verified_at is not null`).length) throw new Error('phone was proven');
  },
  'calling the server directly skips nothing': async (t) => {
    const { ok, sql, open, newcomer, logIn, base } = t, [p, u] = await start(t);
    await fill(p); let call; p.on('request', (r) => { if (r.method() === 'POST' && r.postData()?.includes('Tan')) call = r; });
    await finish(p); await p.getByText('Verify your phone number to continue').waitFor(); ok(!(await accountOf(sql, u.id)), 'not without a proven phone');
    ok(call, 'captured the request');
    const send = async (page, change = (x) => x) => { const h = await call.allHeaders(); return page.request.fetch(base + '/signup/details', { method: 'POST', data: Buffer.from(change(call.postData())), headers: { 'next-action': h['next-action'], 'content-type': h['content-type'], accept: 'text/x-component', origin: base } }); };
    const field = (name, value) => (body) => { const was = new RegExp(`(name="[^"]*_?${name}"\\r\\n\\r\\n)[^\\r]*`); if (!was.test(body)) throw new Error('no field ' + name); return body.replace(was, `$1${value}`); };
    // Now with a proven phone, so only the thing under test is wrong.
    await sql`insert into phone_checks (user_id, phone, verified_at) values (${u.id}, '+6581112222', now()) on conflict (user_id) do update set verified_at = now()`;
    for (const [name, value] of [['year', new Date().getFullYear() - 16], ['country', 'other'], ['country', 'US'], ['terms', ''], ['username', 'admin'], ['month', '13']]) {
      await send(p, field(name, value)); ok(!(await accountOf(sql, u.id)), `${name}=${value} was let through`);
    }
    await sql`update phone_checks set verified_at = now() - interval '2 days' where user_id = ${u.id}`; await send(p); ok(!(await accountOf(sql, u.id)), 'an old check doesn’t count');
    const stranger = await send(await open()); ok(/^\/login/.test(stranger.headers()['x-action-redirect'] ?? ''), 'someone logged out is sent to log in');
    const forged = await p.request.fetch(base + '/signup/details', { method: 'POST', data: Buffer.from(call.postData()), headers: { ...(await call.allHeaders()), origin: 'https://evil.example' } });
    ok(forged.status() >= 400, 'another site can’t send it');
    // And unchanged, it works: the refusals above were for the right reason.
    await sql`update phone_checks set verified_at = now() where user_id = ${u.id}`; await send(p); ok(await accountOf(sql, u.id), 'the honest request works');
    const other = await newcomer(), q = await open(); await logIn(q, other.email); ok(!(await accountOf(sql, other.id)), 'someone else is still not set up');
  },
  'after logging in: setup, then terms, then the booking, and the dashboard when there is nowhere to go back to': async (t) => {
    const { ok, sql, open, logIn, shot, fits } = t, booking = '/coaches/kairo.gg/book?game=mobile-legends', back = (u) => u.pathname + u.search === booking;
    const [p, u] = await start(t, booking); ok(new URL(p.url()).searchParams.get('next') === booking, 'the booking is carried through setup');
    await fill(p, { role: 'I want to coach' }); await prove(p, sql); await finish(p); await p.waitForURL(back);
    await sql`update accounts set terms_version = '2026-01' where id = ${u.id}`;
    await p.goto('/dashboard'); await p.waitForURL('**/terms/accept?next=%2Fdashboard'); await heading(p, 'Our terms have changed'); await fits(p); await shot(p, 'terms');
    await p.goto('/coaches'); await p.goto('/coach/apply'); await p.waitForURL('**/terms/accept**'); // no way around
    const q = await open(); await logIn(q, u.email, booking); await q.waitForURL('**/terms/accept**'); await q.getByRole('button', { name: 'Accept and continue' }).click(); await q.waitForURL(back);
    ok((await accountOf(sql, u.id)).terms_version !== '2026-01', 'saved'); await q.goto('/terms/accept'); await q.waitForURL('**/dashboard');
  },
  'protected pages ask for a login, naming the coach when it’s a booking': async ({ open, shot }) => {
    const p = await open(null, { phone: true });
    await p.goto('/dashboard'); await p.waitForURL('**/login?next=%2Fdashboard'); await heading(p, 'Log in to continue'); await shot(p, 'login-continue-phone');
    await p.goto('/login?next=' + encodeURIComponent('/coaches/kairo.gg/book?game=mobile-legends')); await heading(p, 'Log in to book with Kairo'); await shot(p, 'login-booking-phone');
    await p.goto('/signup/details'); await p.waitForURL('**/login'); await p.goto('/terms/accept'); await p.waitForURL('**/login');
  },
  'a suspended account is told, and can’t go further': async (t) => {
    const { sql, open, logIn } = t, p = await open();
    await sql`update accounts set suspended_at = now() where username = 'quietstorm'`;
    await logIn(p, 'quietstorm@example.com'); await p.waitForURL('**/suspended**'); await heading(p, 'Your account is suspended'); await p.goto('/dashboard'); await p.waitForURL('**/suspended**');
    await sql`update accounts set suspended_at = null where username = 'quietstorm'`;
  },
};
