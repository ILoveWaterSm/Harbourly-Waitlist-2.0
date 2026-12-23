const PASSWORD = 'harbour-test-1';
const fill = async (p, email, password) => { await p.getByLabel('Email').fill(email); await p.getByLabel('Password', { exact: true }).fill(password); };
const heading = (p, name) => p.getByRole('heading', { level: 1, name }).waitFor();
const unique = () => `flow${Date.now()}${Math.floor(Math.random() * 1e4)}@example.com`;
const session = async (p) => (await p.context().cookies()).find((c) => c.name.endsWith('session'));

export default {
  'signing up: problems are named, then the email is verified and setup opens': async ({ open, ok, shot, fits, mail, sql }) => {
    const p = await open(), email = unique();
    await p.goto('/signup'); await fits(p); await shot(p, 'signup');
    await p.getByRole('button', { name: 'Create account' }).click();
    await p.getByText('Enter your full email address').waitFor(); await p.getByText('Enter a password.').waitFor();
    await fill(p, email, 'short'); await p.getByRole('button', { name: 'Create account' }).click();
    await p.getByText('That’s too short').waitFor();
    ok(await p.getByLabel('Email').inputValue() === email, 'typed email is kept');
    await fill(p, email, 'password123'); await p.getByRole('button', { name: 'Create account' }).click();
    await p.getByText('easy to guess').waitFor(); await shot(p, 'signup-problem');
    await fill(p, ` ${email.toUpperCase()} `, 'three quiet harbours'); await p.getByRole('button', { name: 'Show password' }).click();
    ok(await p.getByLabel('Password', { exact: true }).getAttribute('type') === 'text', 'password shows');
    await p.getByRole('button', { name: 'Create account' }).click();
    await p.waitForURL('**/verify-email'); await heading(p, 'Check your email'); await p.getByText(email).waitFor();
    await p.getByText(/another in \d+ second/).waitFor(); await fits(p); await shot(p, 'verify-sent');
    ok(!(await session(p)), 'not logged in before the email is proven');
    await p.goto('/dashboard'); await p.waitForURL('**/login?next=%2Fdashboard');
    const { path } = await mail(email, 'verify_email');
    const [{ hashed }] = await sql`select count(*)::int as hashed from auth_links where token_hash = ${new URL(path, 'http://x').searchParams.get('token')}`;
    ok(hashed === 0, 'only a hash of the link is stored');
    await p.goto(path); await heading(p, 'Verify your email'); await shot(p, 'verify-link');
    await p.getByRole('button', { name: 'Verify my email' }).click(); await p.waitForURL('**/signup/details');
    const c = await session(p); ok(c.httpOnly && c.secure && c.sameSite === 'Lax', 'secure session cookie');
    ok((await sql`select 1 from sessions where token_hash = ${c.value}`).length === 0, 'only a hash of the session is stored');
    await p.goto(path); await heading(p, 'Your email is verified'); // the link works once
  },
  'a link opened in another browser verifies, but asks for the password': async ({ open, ok, mail }) => {
    const p = await open(), other = await open(), email = unique();
    await p.goto('/signup?next=/coaches/kairo.gg/book?game=mobile-legends'); await fill(p, email, 'three quiet harbours');
    await p.getByRole('button', { name: 'Create account' }).click(); await p.waitForURL('**/verify-email');
    await other.goto((await mail(email, 'verify_email')).path); await other.getByRole('button', { name: 'Verify my email' }).click();
    await heading(other, 'Your email is verified'); ok(!(await session(other)), 'not logged in there');
    await other.getByRole('main').getByRole('link', { name: 'Log in' }).click(); await heading(other, 'Log in to book with Kairo');
  },
  'sending the link again, an old link, and an expired one': async ({ open, mail, sql }) => {
    const p = await open(), email = unique();
    await p.clock.install(); await p.goto('/signup'); await fill(p, email, 'three quiet harbours');
    await p.getByRole('button', { name: 'Create account' }).click(); await p.waitForURL('**/verify-email');
    const first = (await mail(email, 'verify_email')).path;
    await p.clock.fastForward(61_000); await p.getByRole('button', { name: 'Send another link' }).click(); await p.getByText('Sent. It can take a minute').waitFor();
    await p.clock.fastForward(61_000); await p.getByRole('button', { name: 'Send another link' }).click(); await p.getByText('We sent one a moment ago').waitFor(); // the server keeps its own time
    await p.goto(first); await heading(p, 'This link no longer works');
    const second = (await mail(email, 'verify_email')).path;
    await sql`update auth_links set expires_at = now() where user_id = (select id from auth.users where email = ${email})`;
    await p.goto(second); await heading(p, 'This link no longer works'); await p.getByText(email).waitFor();
  },
  'signing up with an email that has an account looks the same, and changes nothing': async ({ open, ok, mail, sql }) => {
    const p = await open(), before = await sql`select encrypted_password from auth.users where email = 'mossy@example.com'`;
    await p.goto('/signup'); await fill(p, 'mossy@example.com', 'three quiet harbours');
    await p.getByRole('button', { name: 'Create account' }).click(); await p.waitForURL('**/verify-email'); await heading(p, 'Check your email');
    await mail('mossy@example.com', 'already_registered');
    ok((await sql`select 1 from auth_links l join auth.users u on u.id = l.user_id where u.email = 'mossy@example.com' and kind = 'verify'`).length === 0, 'no link');
    ok((await sql`select encrypted_password from auth.users where email = 'mossy@example.com'`)[0].encrypted_password === before[0].encrypted_password, 'password untouched');
  },
  'a wrong password and an unknown email look the same; the right one opens the dashboard': async ({ open, ok, shot, fits }) => {
    const p = await open(), seen = [];
    await p.goto('/login'); await fits(p); await shot(p, 'login');
    for (const email of ['snapking@example.com', unique()]) {
      await fill(p, email, 'not the password'); await p.getByRole('button', { name: 'Log in', exact: true }).click();
      const alert = p.getByRole('main').getByRole('alert'); await alert.getByText('don’t match').waitFor(); seen.push(await alert.innerText());
      await p.goto('/login');
    }
    ok(seen[0] === seen[1], 'same words');
    await fill(p, 'SnapKing@Example.com', PASSWORD); await p.getByRole('button', { name: 'Log in', exact: true }).click();
    await p.waitForURL('**/dashboard'); await heading(p, 'Welcome, snapking'); await shot(p, 'dashboard-placeholder');
    await p.goto('/login'); await p.waitForURL('**/dashboard'); // already logged in
  },
  'five wrong passwords, then even the right one waits; others can still log in': async ({ open }) => {
    const p = await open(), elsewhere = await open();
    const attempt = async (page, password) => { await page.goto('/login'); await fill(page, 'bunnyhop@example.com', password); await page.getByRole('button', { name: 'Log in', exact: true }).click(); };
    for (let i = 0; i < 5; i++) { await attempt(p, 'wrong wrong wrong'); await p.getByText('don’t match').waitFor(); }
    await attempt(p, PASSWORD); await p.getByText('Too many tries').waitFor();
    await attempt(elsewhere, PASSWORD); await elsewhere.waitForURL('**/dashboard');
  },
  'logging in before verifying sends a new link': async ({ open, mail, sql }) => {
    const p = await open(), email = unique();
    await sql`insert into auth.users (email, encrypted_password) values (${email}, crypt(${PASSWORD}, gen_salt('bf', 6)))`;
    await p.goto('/login'); await fill(p, email, PASSWORD); await p.getByRole('button', { name: 'Log in', exact: true }).click();
    await p.waitForURL('**/verify-email'); await p.goto((await mail(email, 'verify_email')).path);
    await p.getByRole('button', { name: 'Verify my email' }).click(); await p.waitForURL('**/signup/details');
  },
  'signing out ends the session itself, not just the cookie': async ({ open, ok }) => {
    const p = await open();
    await p.goto('/login'); await fill(p, 'tofubao@example.com', PASSWORD); await p.getByRole('button', { name: 'Log in', exact: true }).click(); await p.waitForURL('**/dashboard');
    const old = await session(p);
    ok((await p.request.get('/logout')).status() === 405, 'a link can’t sign anyone out');
    await p.getByRole('button', { name: 'Sign out' }).click(); await p.waitForURL('**/login'); await heading(p, 'Log in'); ok(!(await session(p)), 'cookie gone');
    await p.context().addCookies([old]); await p.goto('/dashboard'); await heading(p, 'Log in again'); // a stolen copy is dead
  },
  'a session that ran out says so, then returns to the same page': async ({ open, sql, shot }) => {
    const p = await open(), next = '/coaches/kairo.gg?reviews=10';
    await p.goto('/login'); await fill(p, 'clutchcat@example.com', PASSWORD); await p.getByRole('button', { name: 'Log in', exact: true }).click(); await p.waitForURL('**/dashboard');
    await sql`update sessions set expires_at = now() where user_id = (select id from auth.users where email = 'clutchcat@example.com')`;
    await p.goto('/dashboard'); await p.waitForURL('**/login?next=%2Fdashboard'); await heading(p, 'Log in again'); await shot(p, 'session-ended');
    await p.goto('/login?next=' + encodeURIComponent(next)); await fill(p, 'clutchcat@example.com', PASSWORD); await p.getByRole('button', { name: 'Log in', exact: true }).click();
    await p.waitForURL('**' + next.replace('?', '\\?'));
  },
  'logging in never leads off this site': async ({ open, ok, base }) => {
    await Promise.all(['https://evil.example', '//evil.example', '/\\evil.example', '/.//evil.example', '/\t/evil.example', 'javascript:alert(1)'].map(async (bad) => {
      const p = await open(); await p.goto('/login?next=' + encodeURIComponent(bad));
      await fill(p, 'sideways@example.com', PASSWORD); await p.getByRole('button', { name: 'Log in', exact: true }).click();
      await p.waitForURL((u) => u.pathname !== '/login'); ok(p.url() === base + '/dashboard', `${bad} led to ${p.url()}`);
    }));
  },
  'Google: new people go to setup, set-up people to where they were, and a failure says so': async ({ open, ok, base, sql }) => {
    const p = await open(), email = unique();
    await p.context().addCookies([{ name: 'test-google', value: email, url: base }]);
    await p.goto('/signup'); await p.getByRole('button', { name: 'Continue with Google' }).click(); await p.waitForURL('**/signup/details');
    ok(!(await sql`select encrypted_password from auth.users where email = ${email}`)[0].encrypted_password, 'no password is set');
    const q = await open(); await q.context().addCookies([{ name: 'test-google', value: 'pixelpat@example.com', url: base }]);
    await q.goto('/login?next=/coaches/vexa'); await q.getByRole('button', { name: 'Continue with Google' }).click(); await q.waitForURL('**/coaches/vexa');
    const r = await open(); await r.goto('/auth/callback?code=stolen'); await r.getByText('Google didn’t log you in').waitFor(); ok(!(await session(r)), 'no session');
    await r.goto('/auth/callback?error=access_denied'); await r.getByText('Google didn’t log you in').waitFor();
  },
  'forgot password says the same for everyone, and only writes to people with an account': async ({ open, ok, shot, fits, mail, sql }) => {
    const said = [], ghost = unique(), google = unique();
    await sql`insert into auth.users (email, email_confirmed_at) values (${google}, now())`;
    await Promise.all(['fivestack@example.com', ghost, google].map(async (email) => {
      const p = await open(); await p.goto('/login'); await p.getByRole('link', { name: 'Forgot your password?' }).click(); await heading(p, 'Forgot your password?');
      await p.getByLabel('Email').fill(email); if (email === ghost) { await fits(p); await shot(p, 'forgot'); }
      await p.getByRole('button', { name: 'Send the link' }).click(); await heading(p, 'Check your email');
      said.push((await p.getByRole('main').innerText()).replace(email, '')); if (email === ghost) await shot(p, 'forgot-sent');
    }));
    ok(said[0] === said[1] && said[1] === said[2], 'same words');
    await mail('fivestack@example.com', 'reset_password'); await mail(google, 'reset_password_google');
    const p = await open(); await p.goto('/forgot-password'); await p.getByLabel('Email').fill(ghost); await p.getByRole('button', { name: 'Send the link' }).click();
    await p.getByText('You asked for a link a moment ago').waitFor(); // the limit doesn't depend on having an account either
  },
  'a new password: signs out everywhere, works once, and the old one stops working': async ({ open, ok, mail, shot, sql }) => {
    const p = await open(), laptop = await open(), email = 'rankedrex@example.com';
    await laptop.goto('/login'); await fill(laptop, email, PASSWORD); await laptop.getByRole('button', { name: 'Log in', exact: true }).click(); await laptop.waitForURL('**/dashboard');
    await p.goto('/forgot-password'); await p.getByLabel('Email').fill(email); await p.getByRole('button', { name: 'Send the link' }).click(); await heading(p, 'Check your email');
    const { path } = await mail(email, 'reset_password');
    await p.goto(path); await p.getByLabel('New password').fill('rankedrex1'); await p.getByRole('button', { name: 'Set new password' }).click(); await p.getByText('easy to guess').waitFor(); await shot(p, 'reset');
    await p.getByLabel('New password').fill('five lanterns at sea'); await p.getByRole('button', { name: 'Set new password' }).click(); await heading(p, 'Your new password is set');
    await mail(email, 'password_changed');
    await laptop.goto('/dashboard'); await heading(laptop, 'Log in again');
    await p.goto(path); await heading(p, 'This link no longer works'); await shot(p, 'reset-dead');
    await p.goto('/login'); await fill(p, email, PASSWORD); await p.getByRole('button', { name: 'Log in', exact: true }).click(); await p.getByText('don’t match').waitFor();
    await fill(p, email, 'five lanterns at sea'); await p.getByRole('button', { name: 'Log in', exact: true }).click(); await p.waitForURL('**/dashboard');
    await sql`update auth.users set encrypted_password = crypt(${PASSWORD}, gen_salt('bf', 6)) where email = ${email}`; ok(true);
  },
  'on the live site nothing made for testing works': async ({ open, ok, idOf, live }) => {
    const url = await live(), p = await open(null, { quiet: true });
    await p.context().addCookies([{ name: 'test-login', value: idOf('snapking'), url }]);
    await p.goto(url + '/dashboard'); await p.waitForURL('**/login?next=%2Fdashboard');
    await fill(p, 'snapking@example.com', PASSWORD); await p.getByRole('button', { name: 'Log in', exact: true }).click(); await p.getByText('Something went wrong on our side').waitFor();
    ok(!(await session(p)), 'the sign-in stand-in refuses');
    await p.getByRole('button', { name: 'Continue with Google' }).click(); await p.getByText('Google didn’t log you in').waitFor();
  },
};
