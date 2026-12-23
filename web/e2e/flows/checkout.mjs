// Checkout, paying on the pretend page, and coming back.
const heading = (p, name) => p.getByRole('heading', { level: 1, name }).waitFor();
/** Holds a time for real, a few weeks out unless `at` says otherwise. */
async function hold({ open, sql, idOf }, gamer, coach, { at, nth = 0, ...options } = {}) {
  const p = await open(gamer, options);
  await p.goto(`/coaches/${coach}/book`); for (let i = 0; i < 3; i++) await p.getByRole('button', { name: 'Later times' }).click();
  await p.getByRole('radio', { name: /, \d\d:\d\d$/ }).nth(nth).check(); await p.getByRole('button', { name: 'Continue to checkout' }).click(); await p.waitForURL('**/checkout/*'); await heading(p, 'Review and pay');
  const id = p.url().split('/').pop(); if (at) { await sql`update bookings set starts_at = ${at} where id = ${id}`; await p.reload(); }
  return { p, id, status: async () => (await sql`select status from bookings where id = ${id}`)[0].status, ends: (left) => sql`update bookings set hold_expires_at = now() + ${left} * interval '1 second' where id = ${id}`, gamer: idOf(gamer) };
}
const toPay = async (p) => { await p.getByRole('button', { name: 'Continue to payment' }).click(); await heading(p, 'Pretend payment page'); };
const another = (p) => p.getByRole('button', { name: 'Choose another time' });
const mails = async (sql, id) => (await sql`select kind from emails where data->>'booking' = ${id} order by id`).map((m) => m.kind).join();

export default {
  'different currency: every amount, then pay and be booked': async (t) => {
    const { ok, shot, fits, sql } = t, { p, id, status } = await hold(t, 'bunnyhop', 'kairo.gg');
    for (const words of ['₱1,850.00', 'Platform fee (6%)', '₱111.00', 'Charged in PHP. Your bank converts ₱1,961.00 to SGD.', 'Cancel up to 1 hour before the start for a full refund of ₱1,961.00.', 'don’t join within 15 minutes of the start, and ₱925.00 is refunded.', 'You’ll pay on Xendit’s secure page.', 'If you do nothing for 72 hours']) await p.getByText(words).first().waitFor();
    ok(/^(30:00|29:\d\d)$/.test(await p.getByRole('timer').innerText()), 'the clock'); ok(await p.getByText('can’t be moved').count() === 0 && await p.getByRole('navigation', { name: 'Main' }).count() === 0, 'no 24-hour line, no sidebar');
    await fits(p); await shot(p, 'checkout'); await toPay(p); ok(await p.getByText('1961.00 PHP').isVisible(), 'the amount asked for');
    await p.getByRole('button', { name: 'Pay', exact: true }).click(); await heading(p, 'You’re booked with Kairo'); ok(await status() === 'confirmed', 'confirmed');
    await p.getByText('24 hours and 1 hour before the session').waitFor(); await p.getByText('request a new time up to 24 hours before').waitFor(); await fits(p); await shot(p, 'booked');
    ok(await mails(sql, id) === 'payment_received,payment_received', 'emails to both');
    ok(await p.getByRole('link', { name: 'View session' }).getAttribute('href') === `/sessions/${id}`, 'session link');
    await p.goto(`/checkout/${id}`); await heading(p, 'You’re booked with Kairo');           // can't be paid for again
    await p.getByRole('link', { name: 'Book another time with Kairo' }).click(); await p.waitForURL('**/coaches/kairo.gg/book?game=mobile-legends');
  },
  'same currency, under 24 hours away': async (t) => {
    const at = new Date(Math.ceil(Date.now() / 36e5) * 36e5 + 20 * 36e5), { ok } = t, { p } = await hold(t, 'clutchcat', 'vexa', { at });
    await p.getByText('This session starts in under 24 hours, so its time can’t be moved.').waitFor(); await p.getByText('S$47.70').first().waitFor(); await p.getByText('You’ll pay on Stripe’s secure page.').waitFor(); ok(await p.getByText('Charged in SGD. Your bank converts S$47.70 to THB.').isVisible(), 'converted for them');
    await toPay(p); await p.getByRole('button', { name: 'Pay', exact: true }).click(); await heading(p, 'You’re booked with Vexa'); ok(await p.getByText('reminder 1 hour before').isVisible() && await p.getByText('request a new time').count() === 0, 'only what still applies');
  },
  'the message confirms the booking with the browser closed; until then the page says it’s being confirmed': async (t) => {
    const { ok, shot, open, base, sql } = t, { p, id, status } = await hold(t, 'nightowl.ph', 'kairo.gg', { nth: 3 });
    await toPay(p); const ref = p.url().split('/').pop(); await p.getByRole('button', { name: 'Pay, but hold back the message' }).click();
    await heading(p, 'Confirming your payment'); await shot(p, 'confirming'); ok(await status() === 'pending_payment', 'coming back confirms nothing');
    await p.reload(); await p.goto(`/checkout/${id}/return?paid=1`); await heading(p, 'Confirming your payment'); ok(await status() === 'pending_payment', 'nor does any address');
    const { createHmac } = await import('node:crypto'), [pay] = await sql`select payment_id, amount, currency from standin.payments where ref = ${ref}`;
    const body = JSON.stringify({ id: 'evt_' + ref, about: 'paid', payment: pay.payment_id, ref, charge: 'ch_' + ref, amount: pay.amount, currency: pay.currency });
    const send = (signature, to = 'test') => fetch(`${base}/api/payments/${to}`, { method: 'POST', body, headers: { 'x-test-signature': signature } }).then((r) => r.status);
    ok(await send('forged') === 400 && await send('forged', 'stripe') !== 200 && await send('forged', 'other') === 404 && await status() === 'pending_payment', 'forged messages are refused');
    await p.goto('about:blank'); const sign = createHmac('sha256', 'harbourly-test').update(body).digest('hex');
    ok(await send(sign, 'stripe') !== 200 && await send(sign) === 200 && await status() === 'confirmed' && await send(sign) === 200, 'the signed one works, once');
    const q = await open('nightowl.ph'); await q.goto(`/checkout/${id}/return`); await heading(q, 'You’re booked with Kairo');
  },
  'the page notices by itself when the message arrives': async (t) => {
    const { sql } = t, { p, id } = await hold(t, 'quietstorm', 'tidewalker'); await toPay(p); await p.getByRole('button', { name: 'Pay, but hold back the message' }).click(); await heading(p, 'Confirming your payment');
    await sql`update bookings set status = 'confirmed', confirmed_at = now() where id = ${id}`; await heading(p, 'You’re booked with Tidewalker');
  },
  'going back without paying, then trying again': async (t) => {
    const { ok, shot, fits, sql } = t, { p, id } = await hold(t, 'sideways', 'hanabi.vlr'); await toPay(p); const page = p.url();
    await p.getByRole('link', { name: 'Go back without paying' }).click(); await heading(p, 'You haven’t finished paying'); await p.getByText('is still held, so you can go back and pay.').waitFor(); ok(await p.getByText('been charged').count() === 0, 'no promise about money from an address'); await fits(p); await shot(p, 'payment-stopped');
    await p.getByRole('link', { name: 'Go back and pay' }).click(); await heading(p, 'Review and pay'); await toPay(p); ok(p.url() === page, 'the same page to pay on, so nobody pays twice');
    await p.goto(`/checkout/${id}?failed=1`); await heading(p, 'Review and pay'); ok(await p.getByText('been charged').count() === 0, 'nor here');
    await sql`update payments set status = 'failed' where booking_id = ${id}`; await p.reload(); await p.getByText('You haven’t been charged. Try again').waitFor(); await p.getByText('Still held, so you can try again').waitFor(); await shot(p, 'checkout-failed');
    await toPay(p); ok(p.url() !== page, 'a new page after a failed one'); await p.goto(`/checkout/${id}/return?stopped=1`); await another(p).click(); await p.waitForURL('**/coaches/hanabi.vlr/book?game=valorant');
  },
  'choosing another time releases this one at once': async (t) => {
    const { ok, open, shot } = t, { p, id, status } = await hold(t, 'rankedrex', 'junebug'); await toPay(p); const page = p.url(); await p.goto(`/checkout/${id}`);
    await another(p).click(); await p.waitForURL('**/coaches/junebug/book?game=cod-mobile'); ok(await status() === 'expired', 'released');
    await p.goto(page); await p.getByText('This page is closed').waitFor(); await p.goto(`/checkout/${id}`); await heading(p, 'This time is no longer held'); await shot(p, 'hold-over');
    const q = await open('snapking'); for (const path of [`/checkout/${id}`, `/checkout/${id}/return`, '/checkout/nonsense']) ok((await q.goto(path)).status() === 404, 'nobody else can see ' + path);
    const r = await open(); await r.goto(`/checkout/${id}`); await r.waitForURL('**/login?next=**');
  },
  'the clock warns, then the hold runs out in front of them': async (t) => {
    const { ok, shot, fits, sql } = t, { p, id, status, ends } = await hold(t, 'kestrel.cod', 'marlowe', { phone: true }); await shot(p, 'checkout-phone');
    await ends(200); await p.reload(); await p.getByText('Less than 5 minutes left to pay. After that, the time is released.').waitFor(); await fits(p); await shot(p, 'checkout-soon');
    await ends(2); await p.reload(); await heading(p, 'This time is no longer held'); await p.getByText('you haven’t been charged').waitFor(); ok(await status() === 'expired' && await mails(sql, id) === 'hold_ended', 'released, with an email');
    ok(await p.getByRole('link', { name: 'Choose another time' }).getAttribute('href') === '/coaches/marlowe/book?game=valorant', 'back to the same coach and game');
  },
  'paid, but too late: told the truth, and refunded': async (t) => {
    const { ok, sql, shot } = t, { p, id } = await hold(t, 'ghostline', 'sable'); await toPay(p); await sql`update bookings set status = 'expired' where id = ${id}`;
    await p.getByRole('button', { name: 'Pay', exact: true }).click(); await heading(p, 'This time is no longer held'); await p.getByText('₱1,038.80, is being refunded').waitFor(); await shot(p, 'paid-too-late');
    ok((await sql`select amount from transfers where booking_id = ${id}`)[0].amount === 103880 && await mails(sql, id) === 'payment_returned', 'a refund and an email are waiting to go');
  },
  'none of the pretend parts exist on the live site': async (t) => {
    const { ok, live, sql } = t; const { p } = await hold(t, 'pallas', 'lumen'); await toPay(p); const path = new URL(p.url()).pathname, site = await live();
    ok((await fetch(site + path)).status === 404, 'the pay page'); ok((await fetch(site + '/api/payments/test', { method: 'POST', body: '{}' })).status === 404, 'its messages');
    for (const name of ['stripe', 'xendit']) ok((await fetch(`${site}/api/payments/${name}`, { method: 'POST', body: '{}' })).status === 500, `${name} without keys is an error, not a stand-in`);
  },
};
