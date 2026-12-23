// Asking for a new time, answering, and what happens when nobody does.
const heading = (p, name, level = 1) => p.getByRole('heading', { level, name }).waitFor();
const text = (p, words) => p.getByText(words).first().waitFor();
const go = (id, role) => `${role === 'coach' ? '/coach' : ''}/sessions/${id}`;
const row = async (sql, id) => (await sql`select * from bookings where id = ${id}`)[0];
/** Opens the form and offers the first `n` times two weeks out. */
async function offer(p, url, n) {
  await p.goto(url); await p.getByRole('link', { name: 'Request a new time' }).click(); await heading(p, 'Request a new time', 2);
  for (let i = 0; i < 2; i++) await p.getByRole('button', { name: 'Later times' }).click();
  for (let i = 0; i < n; i++) await p.getByRole('checkbox', { name: /, \d\d:\d\d$/ }).nth(i).check();
}

export default {
  'the gamer offers three times, the coach picks one, and it moves once': async (t) => {
    const { open, ok, shot, fits, gamer, booking, near, sql } = t, me = await gamer(), id = await booking(me, 'kairo.gg', near(80)), p = await open(me), from = (await row(sql, id)).starts_at;
    await offer(p, go(id), 3); await text(p, '3 of 3 chosen'); ok(await p.locator('input[type=checkbox]:not(:checked):not(:disabled)').count() === 0, 'no fourth'); await text(p, 'the times you offer are held'); await fits(p); await shot(p, 'move-form');
    await p.getByRole('button', { name: 'Send request' }).click(); await heading(p, 'Waiting for Kairo to reply', 2); await p.getByRole('button', { name: 'Withdraw request' }).waitFor(); await fits(p); await shot(p, 'move-waiting');
    ok(await p.getByRole('link', { name: 'Request a new time' }).count() === 0, 'one at a time');
    const c = await open('kairo.gg', { phone: true }); await c.goto(go(id, 'coach')); await heading(c, `${me} asked to move this session`, 2); await text(c, 'held in your calendar'); await fits(c); await shot(c, 'move-answer-phone');
    ok(await c.getByRole('button', { name: 'Move to this time' }).isDisabled(), 'choose first'); await c.getByRole('radio').nth(1).check(); await c.getByRole('button', { name: 'Move to this time' }).click(); await text(c, 'already been moved once');
    const b = await row(sql, id); ok(+b.moved_from === +from && +b.starts_at !== +from, 'moved'); await p.reload(); await text(p, 'Moved from'); await text(p, 'already been moved once'); await shot(p, 'moved');
    await t.mail(`${me}@example.com`, 'move_accepted'); await p.goto(go(id) + '?step=move'); await heading(p, /^Join opens/, 2);
  },
  'the coach asks, the gamer declines, then keeps the time or leaves with everything': async (t) => {
    const { open, ok, shot, fits, gamer, booking, near, sql } = t, me = await gamer(), [one, two] = [await booking(me, 'vexa', near(70)), await booking(me, 'mirae', near(75))], p = await open(me);
    for (const [id, coach] of [[one, 'vexa'], [two, 'mirae']]) {
      const c = await open(coach); await offer(c, go(id, 'coach'), 2); await c.getByRole('button', { name: 'Send request' }).click(); await heading(c, `Waiting for ${me} to reply`, 2);
      await p.goto(go(id)); await heading(p, /asked to move this session/, 2); if (id === one) { await fits(p); await shot(p, 'move-asked'); } await p.getByRole('button', { name: 'Decline' }).click(); await heading(p, 'Keep your original time?', 2);
      if (id === one) { await fits(p); await shot(p, 'move-keep'); } await c.reload(); await text(c, `${me} declined your request`);
    }
    await t.startAt(two, near(1));   // even inside the last hour
    await p.reload(); await p.getByRole('link', { name: 'Cancel booking' }).click(); await text(p, 'You get everything back.'); await p.getByRole('button', { name: 'Cancel booking' }).click(); await heading(p, 'You cancelled this session', 2);
    const b = await row(sql, two); ok(b.gamer_refund === b.total && b.coach_payout === 0, 'everything back');
    await p.goto(go(one)); await p.getByRole('button', { name: 'Keep original time' }).click(); await heading(p, /^Join opens/, 2); ok((await row(sql, one)).status === 'confirmed', 'kept');
  },
  'withdrawing, and a request that runs out': async (t) => {
    const { open, shot, gamer, booking, near, sql, job, mail } = t, me = await gamer(), id = await booking(me, 'lumen', near(85)), p = await open(me);
    await offer(p, go(id), 1); await p.getByRole('button', { name: 'Send request' }).click(); await p.getByRole('button', { name: 'Withdraw request' }).click(); await heading(p, /^Join opens/, 2);
    await offer(p, go(id), 1); await p.getByRole('button', { name: 'Send request' }).click(); await heading(p, 'Waiting for Lumen to reply', 2);
    await sql`update reschedules set expires_at = now() where booking_id = ${id} and status = 'open'`; await job(); await p.reload(); await text(p, 'Your request ran out'); await shot(p, 'move-expired'); await mail(`${me}@example.com`, 'move_expired');
  },
  'a time taken while choosing is said, and leaves the list': async (t) => {
    const { open, ok, gamer, booking, near, sql } = t, me = await gamer(), id = await booking(me, 'junebug', near(90)), p = await open(me);
    await offer(p, go(id), 2); const [first] = await p.locator('input[name=at]').evaluateAll((a) => a.map((x) => x.value)); await booking('mossy', 'junebug', new Date(first));
    await p.getByRole('button', { name: 'Send request' }).click(); await text(p, 'One of those times was just taken'); await text(p, '1 of 3 chosen'); ok((await sql`select 1 from reschedules where booking_id = ${id}`).length === 0, 'nothing sent');
  },
};
