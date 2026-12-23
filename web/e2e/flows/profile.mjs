const state = (p, value) => p.context().addCookies([{ name: 'test-state', value, url: new URL(p.url()).origin }]);
const go = async (p, username, q = '') => { await p.goto(`/coaches/${username}${q}`); await p.getByRole('heading', { name: 'Reviews' }).waitFor(); };
const has = (p, text) => p.getByText(text).first().isVisible();

export default {
  'established coach with several games, converted price': async ({ open, ok, shot, fits }) => {
    const p = await open('snapking'); await go(p, 'kairo.gg');
    ok(await p.title() === 'Kairo | Harbourly', 'page title');
    ok(await has(p, '@kairo.gg') && await has(p, 'Philippines, PHT, same time as you') && await has(p, 'Speaks English, Filipino') && await has(p, '57 reviews'), 'who they are');
    ok(await p.getByText('New coach').count() === 0, 'no label once established');
    ok(await p.getByRole('link', { name: 'Book a session' }).getAttribute('href') === '/coaches/kairo.gg/book', 'book');
    ok(await p.getByRole('link', { name: 'Choose a time for Call of Duty: Mobile' }).getAttribute('href') === '/coaches/kairo.gg/book?game=cod-mobile', 'choose a time carries the game');
    ok(await has(p, 'Kairo’s price is ₱1,850. Your bank converts at checkout.') && await has(p, 'MPL Philippines substitute, 2024 season'), 'price note and credentials');
    ok(await has(p, /Next free/) && await p.locator('aside li').getByText('Today').isVisible() && await p.locator('aside:not(:has(nav)) li').count() === 7, 'a week of availability');
    ok(await p.getByRole('link', { name: 'See all times' }).isVisible() && await p.getByText('Voice intro').count() === 0, 'times link; no voice intro yet');
    await fits(p); await shot(p, 'profile');
  },
  'gallery: arrows, thumbnails, captions': async ({ open, ok }) => {
    const p = await open('snapking'); await go(p, 'kairo.gg');
    const g = p.getByRole('group', { name: 'Kairo’s showcase' }), on = (n) => g.getByText(`${n} of 5`).waitFor();
    await on(1); ok(await g.getByText('End of season').isVisible(), 'first caption');
    await g.getByRole('button', { name: 'Next image' }).click(); await on(2); ok(await g.getByText('The first rotation').isVisible(), 'caption follows');
    await g.getByRole('button', { name: 'Show image 5' }).click(); await on(5);
    ok(await g.getByRole('button', { name: 'Next image' }).getAttribute('aria-disabled') === 'true', 'stops at the last');
    await g.getByRole('button', { name: 'Previous image' }).click(); await on(4);
    ok(await g.locator('img').evaluateAll((all) => all.every((i) => i.naturalWidth > 0 || i.loading === 'lazy')), 'images load');
  },
  'one game, own currency, one image': async ({ open, ok, fits, shot }) => {
    const p = await open('snapking'); await go(p, 'vexa');
    ok(await has(p, 'S$45') && await p.getByText('Your bank converts').count() === 0 && await p.getByText('Choose a time').count() === 0, 'exact price, header button only');
    ok(await p.getByRole('heading', { name: 'Game', exact: true }).isVisible(), 'singular');
    ok(await has(p, 'Immortal 2 at the end of this act') && await p.getByRole('button', { name: 'Next image' }).count() === 0, 'one image has no controls');
    await fits(p); await shot(p, 'profile-one-game');
  },
  'new coach, no reviews, no showcase': async ({ open, ok, fits, shot }) => {
    const p = await open('snapking'); await go(p, 'nullpoint');
    ok(await has(p, 'New coach') && await has(p, 'No reviews yet. They show here after nullpoint’s sessions.'), 'label and empty reviews');
    ok(await p.getByRole('heading', { name: 'Showcase' }).count() === 0, 'showcase is left out');
    await fits(p); await shot(p, 'profile-new');
  },
  'more reviews, five at a time': async ({ open, ok }) => {
    const p = await open('snapking'); await go(p, 'pallas'); const all = p.locator('#reviews > li');
    ok(await all.count() === 5 && await has(p, 'Showing 5 of 8'), 'first five');
    await p.getByRole('button', { name: 'Show more reviews' }).click(); await p.getByText('Showing all 8').waitFor();
    ok(await all.count() === 8 && await all.nth(5).evaluate((e) => e === document.activeElement), 'the rest, with focus on the first new one');
  },
  'your own profile has no way to book': async ({ open, ok, fits, shot }) => {
    const p = await open('kairo.gg'); await go(p, 'kairo.gg');
    ok(await has(p, 'This is your profile') && await p.getByRole('link', { name: 'Edit profile' }).isVisible(), 'says so');
    for (const name of [/Book a session/, /Choose a time/, /See all times/]) ok(await p.getByRole('link', { name }).count() === 0, `no ${name}`);
    await fits(p); await shot(p, 'profile-own');
  },
  'visitors can look and start booking': async ({ open, ok, fits, shot }) => {
    const p = await open(); await go(p, 'Kairo.gg');
    ok(await p.getByRole('link', { name: 'Book a session' }).isVisible() && await p.getByRole('link', { name: 'Sign up' }).isVisible(), 'both links');
    await fits(p); await shot(p, 'profile-guest');
    await p.getByRole('link', { name: 'Back to all coaches' }).click(); await p.waitForURL('**/coaches');
  },
  'unknown coach': async ({ open, ok, shot }) => {
    const p = await open('snapking');
    for (const name of ['nobody', 'snapking']) { const r = await p.goto('/coaches/' + name); ok(r.status() === 404, `${name} is a 404`); }
    await p.getByRole('heading', { name: 'We couldn’t find that coach' }).waitFor(); await shot(p, 'profile-not-found');
  },
  'loading, then an error that can be retried': async ({ open, shot }) => {
    const p = await open('snapking'); await p.goto('/coaches'); await state(p, 'slow');
    await p.goto('/coaches/vexa', { waitUntil: 'commit' }); await p.getByRole('status', { name: 'Loading profile' }).waitFor(); await shot(p, 'profile-loading');
    await p.getByRole('heading', { name: 'Reviews' }).waitFor();
    await state(p, 'down'); await p.reload(); await p.getByText('We couldn’t load the rest of this profile').waitFor(); await shot(p, 'profile-error');
    await state(p, 'ok'); await p.getByRole('button', { name: 'Try again' }).click(); await p.getByRole('heading', { name: 'Reviews' }).waitFor();
  },
  'phone: order of sections, and swiping': async ({ open, ok, shot }) => {
    const p = await open('snapking', { phone: true }); await go(p, 'kairo.gg'); await shot(p, 'profile-phone');
    const tops = []; for (const name of ['About', 'Showcase', 'Games', 'Availability', 'Reviews']) tops.push((await p.getByRole('heading', { name, exact: true }).boundingBox()).y);
    ok(tops.every((y, i) => !i || y > tops[i - 1]), 'about, showcase, games, availability, reviews');
    ok(!(await p.getByRole('button', { name: 'Next image' }).isVisible()), 'no arrows on a phone');
    await p.getByRole('group', { name: 'Kairo’s showcase' }).locator('ul').first().evaluate((e) => e.scrollBy({ left: e.clientWidth }));
    await p.getByText('2 of 5').waitFor();
  },
};
