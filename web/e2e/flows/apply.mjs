// Applying to coach: the draft, sending it, the team's answers, and sending it again.
const heading = (p, name, level = 1) => p.getByRole('heading', { level, name, exact: typeof name === 'string' }).waitFor();
const text = (p, words) => p.getByText(words).first().waitFor();
const press = (p, name) => p.getByRole('button', { name, exact: true }).click();
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNkYPhfz0AEYBxVSF+FAP5FDvcfRYWgAAAAAElFTkSuQmCC', 'base64');
const pic = (name) => ({ name, mimeType: 'image/png', buffer: png });
const FORM = '/coach/apply/details', HOME = '/coach/dashboard';
/** An application the team is looking at. */
async function sent(t, more = {}) {
  const me = await t.gamer(), id = t.idOf(me), { sql } = t;
  await sql`insert into coaches (id, motivation) values (${id}, 'I like teaching.')`; const [g] = await sql`insert into coach_games (coach_id, game_id, rank) values (${id}, 'valorant', 'Immortal 2') returning id`;
  await sql`insert into uploads (owner_id, kind, coach_game_id, path, file_name, mime, bytes, check_status, ready_at) values (${id}, 'rank_proof', ${g.id}, ${'checked/' + g.id}, 'valorant.png', 'image/png', 9, 'private', now())`;
  await sql`update coaches set ${sql({ status: 'submitted', submitted_at: new Date(), submitted_as: sql.json({ games: '', link: '', story: '' }), ...more })} where id = ${id}`; await sql`update coach_games set status = 'under_review' where id = ${g.id}`;
  return { me, id, game: g.id };
}

export default {
  'someone applies, leaves half way, comes back and sends it': async (t) => {
    const { open, ok, shot, fits, gamer, sql, idOf, mail } = t, me = await gamer(), p = await open(me);
    await p.goto(HOME); await p.waitForURL('**/coach/apply'); await heading(p, 'Become a coach'); await text(p, /A bank account in Singapore/); await fits(p); await shot(p, 'apply-intro'); await press(p, 'Start your application'); await p.waitForURL('**' + FORM); await heading(p, 'Your coach application');
    await press(p, 'Continue'); await text(p, /at least one game|Add a game|game you/i); await p.getByRole('group', { name: 'Add a game' }).waitFor(); await fits(p); await shot(p, 'apply-empty');
    await press(p, 'Valorant'); await heading(p, 'Valorant', 3); await press(p, 'Riftbound'); await heading(p, 'Riftbound', 3); await press(p, 'Remove Riftbound'); await p.getByRole('button', { name: 'Riftbound', exact: true }).waitFor();
    await p.getByLabel('Rank or top achievement').fill('Immortal 2'); await p.getByLabel('What made you start coaching?').fill('I coached my school team.\nI want to do it properly.'); await text(p, 'Draft saved');
    await p.locator('input[type=file]').setInputFiles([pic('valorant-rank.png'), { name: 'rank.heic', mimeType: 'image/heic', buffer: png }]); await text(p, 'rank.heic isn’t a JPG, PNG or WebP.'); await p.getByRole('button', { name: 'Remove valorant-rank.png' }).waitFor(); await text(p, '1 of 5 added.'); await fits(p); await shot(p, 'apply-form');
    await p.goto(HOME); await heading(p, 'Finish your application', 2); await text(p, /You’ve started with Valorant/); await shot(p, 'apply-draft'); await p.getByRole('link', { name: 'Continue your application' }).click(); await p.waitForURL('**' + FORM);
    ok(await p.getByLabel('Rank or top achievement').inputValue() === 'Immortal 2' && (await p.getByLabel('What made you start coaching?').inputValue()).startsWith('I coached my school team.'), 'kept'); await p.getByRole('button', { name: 'Remove valorant-rank.png' }).waitFor();
    await p.getByLabel(/Marketplace profile/).fill('not a link'); await press(p, 'Continue'); await p.locator('[aria-invalid="true"]').first().waitFor(); ok(await p.getByLabel(/Marketplace profile/).getAttribute('aria-invalid') === 'true', 'the link is marked'); await p.getByLabel(/Marketplace profile/).fill('metafy.gg/@me'); await press(p, 'Continue');
    await p.waitForURL('**?step=check'); await heading(p, 'Send your application?'); await text(p, 'metafy.gg/@me'); await text(p, '1 screenshot'); await fits(p); await shot(p, 'apply-check'); await press(p, 'Submit application'); await p.waitForURL('**' + HOME);
    await heading(p, 'Your application is under review', 2); await text(p, 'https://metafy.gg/@me'); await fits(p); await shot(p, 'apply-sent'); await mail(`${me}@example.com`, 'application_sent'); await p.goto(FORM); await p.waitForURL('**' + HOME); await p.goto('/coach/apply'); await p.waitForURL('**' + HOME);
    ok((await sql`select status from coaches where id = ${idOf(me)}`)[0].status === 'submitted', 'sent');
    const other = await open('mossy', { quiet: true }), [u] = await sql`select id from uploads where owner_id = ${idOf(me)}`; ok((await other.request.get(`/api/uploads/${u.id}`)).status() === 404, 'nobody else can open the proof');
  },
  'the team sends it back, and it goes again once that part has changed': async (t) => {
    const { open, ok, shot, fits, sql, job, mail } = t, { me, id } = await sent(t), p = await open(me), ph = await open(me, { phone: true });
    await sql`update coaches set submitted_as = (select jsonb_build_object('games', submitted_as->>'games', 'link', '', 'story', '')) where id = ${id}`; await sql`select team.reject_coach(${me}, 'story', 'Tell us a bit more.')`; await job(); ok((await mail(`${me}@example.com`, 'application_rejected')).path, 'emailed');
    await ph.goto(HOME); await heading(ph, 'Your application needs a change', 2); await text(ph, 'Tell us a bit more.'); await shot(ph, 'apply-rejected-phone'); await sql`update coaches set submitted_as = jsonb_set(submitted_as, '{story}', '"I like teaching."') where id = ${id}`;
    await p.goto('/coach/apply'); await p.waitForURL('**' + FORM); await heading(p, 'Change your application'); await text(p, 'The team asked you to change this part.'); ok(await p.getByRole('button', { name: 'Continue' }).isDisabled(), 'not before it changes'); await fits(p); await shot(p, 'apply-rejected');
    await p.getByLabel('What made you start coaching?').fill('I like teaching, and I’ve helped eight friends reach Immortal.'); await press(p, 'Continue'); await p.waitForURL('**?step=check'); await press(p, 'Submit application'); await heading(p, 'Your application is under review', 2);
  },
  'a third rejection means a wait, and the team can approve or close for good': async (t) => {
    const { open, ok, shot, sql } = t, a = await sent(t, { rejection_count: 2 }), b = await sent(t), c = await sent(t), p = await open(a.me);
    await sql`select team.reject_coach(${a.me}, 'rank_too_low')`; await p.goto(HOME); await text(p, /You can send it again from/); await p.goto(FORM); await p.getByLabel('Rank or top achievement').fill('Radiant'); await text(p, 'Draft saved'); ok(await p.getByRole('button', { name: 'Continue' }).isDisabled(), 'waits'); await shot(p, 'apply-wait'); await p.goto(`${FORM}?step=check`); await heading(p, 'Change your application');
    await sql`select team.approve_coach(${b.me})`; const q = await open(b.me); await q.goto(HOME); await heading(q, 'You’re approved', 2);
    await sql`select team.not_eligible(${c.me})`; const r = await open(c.me); await r.goto('/coach/apply'); await r.waitForURL('**' + HOME); await heading(r, 'You can’t coach on Harbourly', 2); await shot(r, 'apply-closed');
  },
  'coaching isn’t offered where payouts aren’t, and trouble is explained': async (t) => {
    const { open, gamer, shot, base } = t, far = await open(await gamer('Asia/Jakarta', 'ID', 'USD')); await far.goto('/coach/apply'); await text(far, 'Coaching isn’t available in Indonesia yet.'); await shot(far, 'apply-far'); await far.goto(FORM); await far.waitForURL('**/coach/apply');
    const me = await gamer(), p = await open(me, { quiet: true }); await t.sql`insert into coaches (id) values (${t.idOf(me)})`; await p.context().addCookies([{ name: 'test-state', value: 'down', url: base }]); await p.goto(HOME); await text(p, 'We couldn’t load your dashboard');
    const v = await open(); await v.goto(HOME); await v.waitForURL('**/login?next=*');
  },
};
