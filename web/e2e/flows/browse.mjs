const rows = (p) => p.locator('#results > li');
const ready = (p) => rows(p).first().waitFor();
const first = (p) => rows(p).first().getByRole('heading').innerText();
const state = (p, value) => p.context().addCookies([{ name: 'test-state', value, url: new URL(p.url()).origin }]);

export default {
  'results: cheapest first, converted prices, next free time': async ({ open, ok, shot, fits }) => {
    const p = await open('snapking'); await p.goto('/coaches'); await ready(p);
    ok(await p.getByRole('heading', { name: '15 coaches' }).isVisible(), 'count');
    ok(await rows(p).count() === 12, 'first page is 12');
    const row = (name) => rows(p).filter({ hasText: name });
    const sable = await row('Sable').innerText();
    ok((await first(p)).startsWith('Sable') && /≈\s*about\s*S\$23/.test(sable) && sable.includes('New coach') && sable.includes('No reviews yet'), 'cheapest coach: ' + sable);
    const mirae = await row('Mirae').innerText();
    ok(/from S\$38/.test(mirae) && mirae.includes('+1 game') && mirae.includes('Riftbound') && !mirae.includes('≈'), 'cheapest of two games, own currency: ' + mirae);
    ok(!(await row('Pallas').innerText()).includes('from'), 'no "from" with one game');
    ok(await rows(p).getByText(/\d\d:00 SGT/).count() === 12, 'every row has a next free time');
    ok(await p.getByText('Prices in SGD. ≈ means converted').isVisible(), 'explains ≈');
    await fits(p); await shot(p, 'browse');
  },
  'the whole row opens the profile': async ({ open, ok }) => {
    const p = await open('snapking'); await p.goto('/coaches'); await ready(p);
    await rows(p).filter({ hasText: 'Pallas' }).getByText('Mythical Glory').click({ force: true });
    await p.waitForURL('**/coaches/pallas'); ok(true);
  },
  'filters, sorting, clearing and going back': async ({ open, ok, shot, fits }) => {
    const p = await open('snapking'); await p.goto('/coaches'); await ready(p);
    await p.getByLabel('Game').selectOption('Mobile Legends'); await p.waitForURL('**/coaches?game=mobile-legends');
    await p.getByRole('heading', { name: '4 coaches for Mobile Legends' }).waitFor();
    ok(!(await rows(p).filter({ hasText: 'Kairo' }).innerText()).includes('from'), 'the exact price for the chosen game');
    await p.getByLabel('Max price').selectOption('Up to S$40'); await p.getByRole('heading', { name: '3 coaches for Mobile Legends, up to S$40' }).waitFor();
    await p.getByLabel('Sort by').selectOption('Highest rating'); await p.waitForURL('**sort=rating');
    await p.waitForFunction(() => document.querySelector('#results h3')?.textContent === 'Tidewalker');
    await fits(p); await shot(p, 'browse-filtered');
    await p.goBack(); await p.waitForFunction(() => document.querySelector('[name=sort]').value === 'price');
    await p.getByRole('button', { name: 'Clear filters' }).click(); await p.getByRole('heading', { name: '15 coaches' }).waitFor();
    ok(await p.getByRole('button', { name: 'Clear filters' }).count() === 0 && await p.getByLabel('Game').inputValue() === '', 'filters are cleared');
    await p.getByLabel('Sort by').selectOption('Most reviewed');
    await p.waitForFunction(() => document.querySelector('#results h3')?.textContent === 'Kairo');
  },
  'load more adds the rest and moves the keyboard there': async ({ open, ok }) => {
    const p = await open('snapking'); await p.goto('/coaches'); await ready(p);
    ok(await p.getByText('Showing 12 of 15').isVisible(), 'how many are showing');
    await state(p, 'slow');
    await p.getByRole('button', { name: 'Load more coaches' }).click();
    await p.locator('button[aria-busy]').getByText('Loading more coaches').waitFor();
    ok(await rows(p).count() === 12, 'the list stays while more load');
    await p.getByText('Showing all 15').waitFor(); ok(await rows(p).count() === 15, 'all 15');
    ok(await rows(p).nth(12).getByRole('link').evaluate((e) => e === document.activeElement), 'focus on the first new coach');
    await p.reload(); await ready(p); ok(await rows(p).count() === 15, 'a reload keeps them');
  },
  'no results say the lowest price and offer a way out': async ({ open, ok, shot, fits }) => {
    const p = await open('snapking'); await p.goto('/coaches?game=counter-strike-2&max=30');
    await p.getByRole('heading', { name: 'No Counter-Strike 2 coaches up to S$30' }).waitFor();
    ok(await p.getByText('price right now is S$35 a session').isVisible(), 'the lowest price');
    await fits(p); await shot(p, 'browse-empty');
    await p.getByRole('link', { name: 'Show all prices' }).click();
    await p.getByRole('heading', { name: '3 coaches for Counter-Strike 2' }).waitFor();
  },
  'loading rows, then an error that keeps the filters': async ({ open, ok, shot }) => {
    const p = await open('snapking'); await p.goto('/coaches'); await ready(p);
    await state(p, 'slow'); await p.getByLabel('Game').selectOption('Valorant');
    await p.getByRole('status', { name: 'Loading coaches' }).waitFor(); await shot(p, 'browse-loading');
    await p.getByRole('heading', { name: '4 coaches for Valorant' }).waitFor();
    await state(p, 'down'); await p.reload();
    await p.getByRole('heading', { name: 'We couldn’t load coaches' }).waitFor(); await shot(p, 'browse-error');
    ok(await p.getByLabel('Game').inputValue() === 'valorant', 'filters are kept');
    await state(p, 'ok'); await p.getByRole('button', { name: 'Try again' }).click();
    await p.getByRole('heading', { name: '4 coaches for Valorant' }).waitFor();
  },
  'prices and times follow the viewer; visitors get their country’s': async ({ open, ok }) => {
    const p = await open('sideways'); await p.goto('/coaches'); await ready(p);
    ok(/≈\s*about\s*Rp \d+,000/.test(await rows(p).first().innerText()) && await rows(p).getByText('WIB').count() === 12, 'rupiah and Jakarta time');
    ok(await rows(p).first().getByText('1 hour ahead of you').isVisible(), 'zone difference');
    const guest = await open(); await guest.goto('/coaches'); await ready(guest);
    ok(await guest.getByText('Prices in SGD.').isVisible(), 'Singapore when unknown');
    await guest.setExtraHTTPHeaders({ 'x-vercel-ip-country': 'MY', 'x-vercel-ip-timezone': 'Asia/Kuala_Lumpur' }); await guest.reload(); await ready(guest);
    ok(await guest.getByText('Prices in MYR.').isVisible() && await rows(guest).getByText('MYT').count() > 0, 'ringgit from Malaysia');
  },
  'phone': async ({ open, ok, shot }) => {
    const p = await open('snapking', { phone: true }); await p.goto('/coaches'); await ready(p);
    ok(await rows(p).count() === 12, 'rows'); await shot(p, 'browse-phone');
  },
};
