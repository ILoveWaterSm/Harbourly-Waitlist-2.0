// Reporting a problem, the other person's response, evidence and outcomes.
const heading = (p, name, level = 1) => p.getByRole('heading', { level, name, exact: typeof name === 'string' }).waitFor();
const text = (p, words) => p.getByText(words).first().waitFor();
const press = (p, name) => p.getByRole('button', { name, exact: true }).click();
const go = (id, role, page = '') => `${role === 'coach' ? '/coach' : ''}/sessions/${id}${page}`;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNkYPhfz0AEYBxVSF+FAP5FDvcfRYWgAAAAAElFTkSuQmCC', 'base64');
const pic = (name) => ({ name, mimeType: 'image/png', buffer: png }), pdf = (name) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 statement') });
const add = (p, files) => p.locator('input[type=file]').setInputFiles(files, { timeout: 20000 });   // 14 MB takes a while on a busy machine
const waiting = (t, me, coach, more) => t.booking(me, coach, t.near(-5), 'pending_confirmation', { release_at: t.near(68), ended_at: t.near(-4), ...more });

export default {
  'the gamer reports with evidence, the coach responds, and both read it': async (t) => {
    const { open, ok, shot, fits, gamer, sql, job, mail } = t, me = await gamer(), id = await waiting(t, me, 'kairo.gg'), g = await open(me), c = await open('kairo.gg');
    await g.goto(go(id)); await g.getByRole('link', { name: 'Report a problem' }).click(); await heading(g, 'Report a problem'); await fits(g); await shot(g, 'report-form');
    await press(g, 'Send report'); await text(g, 'Choose what went wrong.'); await text(g, 'Describe what happened, so the team can look into it.'); await shot(g, 'report-errors');
    await g.getByText('Technical problems stopped the session').click(); await g.getByLabel('What happened?').fill('Kairo’s shared screen kept freezing from about 20:20, so I couldn’t follow the replay review.\nWe both rejoined twice and it didn’t help.');
    await add(g, [pic('share-freeze-2031.png'), { name: 'share-freeze.mov', mimeType: 'video/quicktime', buffer: png }, { name: 'full-match.png', mimeType: 'image/png', buffer: Buffer.alloc(14.2 * 1024 * 1024) }]);
    await text(g, 'share-freeze.mov isn’t a JPG, PNG, WebP or PDF.'); await text(g, 'full-match.png is 14.2 MB. Files can be up to 10 MB.'); await g.getByRole('button', { name: 'Remove share-freeze-2031.png' }).waitFor(); await fits(g); await shot(g, 'report-files');
    await add(g, [pic('a.png'), pdf('b.pdf')]); await text(g, '3 of 5 added.'); await g.getByRole('button', { name: 'Remove a.png' }).click(); await text(g, '2 of 5 added.'); await press(g, 'Send report');
    await heading(g, 'We’ve got your report'); await text(g, '2 files'); await fits(g); await shot(g, 'report-sent'); await g.getByRole('link', { name: 'View session' }).click(); await g.waitForURL(`**/sessions/${id}`); await heading(g, 'Problem reported', 2); await text(g, 'No response from Kairo yet'); await fits(g); await shot(g, 'report-open');
    await g.goto('/dashboard'); await heading(g, 'Technical problems stopped the session', 3); await job(); const { path } = await mail('kairo.gg@example.com', 'report_received');
    await c.goto(go(id, 'coach')); await heading(c, `${me} reported a problem`, 2); await shot(c, 'report-against-coach'); await c.goto(go(id, 'coach', '/report')); await c.waitForURL('**/respond'); ok(path === new URL(c.url()).pathname, 'email goes there: ' + path);
    const seen = await c.request.get(await c.getByRole('link', { name: 'share-freeze-2031.png' }).getAttribute('href')); ok(seen.ok() && seen.headers()['content-type'] === 'image/png', 'the coach can open it'); const paper = await c.request.get(await c.getByRole('link', { name: 'b.pdf' }).getAttribute('href')); ok(/attachment.*b\.pdf/.test(paper.headers()['content-disposition']), 'a PDF is saved, not opened');
    const x = await open('mossy', { quiet: true }), file = await c.getByRole('link', { name: 'share-freeze-2031.png' }).getAttribute('href'); ok((await x.request.get(file)).status() === 404 && (await (await open()).request.get(file)).status() === 404, 'nobody else can'); ok((await x.goto(go(id, 'gamer', '/report'))).status() === 404, 'nor the page');
    await c.getByLabel('Your response').fill('The share froze a few times, so we carried on by voice until 21:00.'); await add(c, [pic('chat-notes.png')]); await text(c, '1 of 5 added.'); await fits(c); await shot(c, 'report-respond');
    await press(c, 'Send response'); await heading(c, 'Your response is with the team'); await fits(c); await shot(c, 'report-responded'); await c.goto(go(id, 'coach')); await text(c, 'Under review');
    await g.goto(go(id)); await text(g, 'we carried on by voice'); await g.getByRole('link', { name: 'chat-notes.png' }).waitFor(); await shot(g, 'report-review'); ok((await sql`select count(*)::int as n from dispute_files f join disputes d on d.id = f.dispute_id where d.booking_id = ${id}`)[0].n === 3, 'three files');
  },
  'the coach reports, and the gamer responds from the dashboard': async (t) => {
    const { open, ok, shot, fits, gamer } = t, me = await gamer(), id = await waiting(t, me, 'mirae'), c = await open('mirae'); await c.goto(go(id, 'coach')); await c.getByRole('link', { name: 'Report a problem' }).click(); await heading(c, 'Report a problem');
    ok(await c.getByRole('radio').count() === 4, 'the coach’s own reasons'); await c.getByText('Gamer didn’t show up').click(); await c.getByLabel('What happened?').fill('I waited until 21:00.'); await press(c, 'Send report'); await heading(c, 'We’ve got your report');
    const g = await open(me, { phone: true }); await g.goto('/dashboard'); await heading(g, 'Mirae reported a problem', 3); await shot(g, 'report-dashboard-phone'); await g.getByRole('link', { name: 'Read and respond' }).click(); await heading(g, 'Respond to Mirae’s report'); await text(g, 'I waited until 21:00.'); await shot(g, 'report-respond-phone');
    await press(g, 'Send response'); await text(g, 'Say what happened from your side.'); await g.getByLabel('Your response').fill('My internet was down.'); await press(g, 'Send response'); await heading(g, 'Your response is with the team'); await fits(g);
    await g.goto('/dashboard'); await text(g, 'Nothing needs you right now'); await text(g, 'Disputed');
  },
  'a coach who never came: reported from the call, then refunded by itself': async (t) => {
    const { open, shot, fits, gamer, booking, near, minute, sql, job } = t, me = await gamer(), id = await booking(me, 'vexa', near(1)), g = await open(me); await minute(g, id, 5); await g.goto(go(id, 'gamer', '/report')); await text(g, 'You can report a problem once the session is over.'); await shot(g, 'report-early');
    await minute(g, id, 16); await g.goto(go(id, 'gamer', '/report?reason=no-show')); await heading(g, 'Report a no-show'); await fits(g); await shot(g, 'report-no-show'); await g.getByLabel('What happened?').fill('I joined at 19:53 and waited.'); await press(g, 'Report a no-show'); await heading(g, 'We’ve got your report');
    await g.getByRole('link', { name: 'View session' }).click(); await g.waitForURL(`**/sessions/${id}`); await text(g, 'you’re refunded in full automatically.'); await sql`update disputes set respond_by = now(), auto_refund_at = now() where booking_id = ${id}`; await job(); await g.reload(); await heading(g, 'You’ve been refunded in full', 2); await text(g, 'Vexa didn’t respond in time.'); await text(g, 'S$47.70'); await fits(g); await shot(g, 'report-refunded');
    const c = await open('vexa'); await c.goto(go(id, 'coach')); await heading(c, `${me} was refunded in full`, 2); if ((await c.locator('main').innerText()).includes('47.70')) throw new Error('the coach sees what the gamer paid');
  },
  'settled for the coach, split, and a payment problem of one’s own': async (t) => {
    const { open, ok, shot, fits, gamer, sql } = t, me = await gamer(), id = await waiting(t, me, 'vexa'), split = await waiting(t, me, 'mirae'), g = await open(me), c = await open('vexa'), note = 'The session went ahead by voice and chat until 21:00.';
    const settle = async (id, by, reason, how, note) => { const [d] = await sql`insert into disputes (booking_id, filed_by, about, reason, description, respond_by) values (${id}, ${by}, 'session', ${reason}, 'It went wrong.', now() + interval '2 days') returning id`; await sql`update bookings set status = 'disputed' where id = ${id}`; await sql`select settle_dispute(${d.id}, ${how}, ${note})`; };
    await settle(id, 'gamer', 'technical', 'paid', note); await g.goto(go(id)); await heading(g, 'The payment was released to Vexa', 2); await text(g, note); await heading(g, 'How was your session with Vexa?', 2); await fits(g); await shot(g, 'report-paid'); await c.goto(go(id, 'coach')); await heading(c, 'The payment was released to you', 2); await text(c, 'S$39.60');
    await settle(split, 'coach', 'gamer_no_show', 'split', null); await g.goto(go(split)); await heading(g, 'The price was split in half', 2); await shot(g, 'report-split');
    await g.goto(go(id)); await text(g, 'Something wrong with the payment?'); await g.getByRole('link', { name: 'Report a problem' }).click(); await heading(g, 'Report a payment problem'); await fits(g); await shot(g, 'report-payment'); await g.getByText('Charged twice').click(); await g.getByLabel('What happened?').fill('Two charges of S$47.70 on 5 Oct.'); await press(g, 'Send report'); await heading(g, 'We’ve got your report'); await text(g, 'so Vexa isn’t involved');
    await g.goto(go(id)); await heading(g, 'Payment problem reported', 2); await shot(g, 'report-payment-open'); await c.reload(); ok(!(await c.locator('main').innerText()).includes('Payment problem'), 'the coach isn’t told'); await c.goto(go(id, 'coach', '/report')); await heading(c, 'Report a payment problem');
  },
};
