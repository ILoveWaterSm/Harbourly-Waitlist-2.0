export default {
  'visitor sees the top bar and no sidebar': async ({ open, ok, shot, fits }) => {
    const p = await open();
    await p.goto('/');
    ok(p.url().endsWith('/coaches'), 'home should lead a visitor to Browse coaches');
    await p.getByRole('link', { name: 'Log in' }).waitFor();
    ok(await p.getByRole('navigation').count() === 0, 'a visitor should have no sidebar');
    await p.getByRole('heading', { name: '15 coaches' }).waitFor(); // streams in after the shell
    await fits(p); await shot(p, 'shell-guest');
  },
  'gamer sees their sidebar with the current page marked': async ({ open, ok, shot, fits }) => {
    const p = await open('snapking');
    await p.goto('/coaches');
    const nav = p.getByRole('navigation', { name: 'Main' });
    ok(await nav.locator('[aria-current=page]').innerText() === 'Browse coaches', 'current page');
    ok(await nav.getByText('Become a coach').isVisible(), 'invitation to coach');
    ok(await nav.getByText('Coach dashboard').count() === 0, 'no coach links for a gamer');
    await p.goto('/library'); await fits(p); await shot(p, 'library-gamer');
  },
  'coach sees both blocks': async ({ open, ok }) => {
    const p = await open('kairo.gg');
    await p.goto('/coaches');
    const nav = p.getByRole('navigation', { name: 'Main' });
    ok(await nav.getByText('Coach dashboard').isVisible() && await nav.getByText('My sessions').isVisible(), 'both blocks');
    ok(await nav.getByText('Become a coach').count() === 0, 'no invitation once they coach');
  },
  'phone menu opens, closes with Escape, and closes on navigation': async ({ open, ok, shot }) => {
    const p = await open('kairo.gg', { phone: true });
    await p.goto('/library'); await shot(p, 'library-phone');
    await p.getByRole('button', { name: 'Open menu' }).tap();
    const nav = p.getByRole('navigation', { name: 'Main' });
    ok(await nav.isVisible(), 'menu shows'); await p.screenshot({ path: 'shots/menu-phone.png' });
    await p.keyboard.press('Escape'); ok(!(await nav.isVisible()), 'Escape closes it');
    await p.getByRole('button', { name: 'Open menu' }).tap();
    await nav.getByText('Browse coaches').tap(); await p.waitForURL('**/coaches');
    ok(!(await nav.isVisible()), 'closes after choosing a page');
  },
  'a wrong address gets a way back': async ({ open, ok, shot }) => {
    const p = await open(); const r = await p.goto('/nope');
    ok(r.status() === 404, 'status 404'); await shot(p, 'not-found');
    await p.getByRole('link', { name: 'Browse coaches' }).click(); await p.waitForURL('**/coaches');
  },
};
