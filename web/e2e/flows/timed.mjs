// What happens by itself: sessions ending, reminders, holds running out, emails and refunds going out.
export default {
  'one run does everything that is due, and a second changes nothing': async ({ ok, gamer, booking, near, sql, job }) => {
    const me = await gamer(), to = `${me}@example.com`, over = await booking(me, 'vexa', near(-1)), soon = await booking(me, 'mirae', near(1)), hold = await booking(me, 'vexa', near(70), 'pending_payment', { hold_expires_at: new Date(Date.now() - 1000) });
    await job(); const status = async (id) => (await sql`select status from bookings where id = ${id}`)[0].status, inbox = async () => (await sql`select subject from standin.emails where recipient = ${to} order by subject`).map((m) => m.subject);
    ok(await status(over) === 'pending_confirmation' && await status(hold) === 'expired' && await status(soon) === 'confirmed', 'states');
    let first = []; for (let i = 0; i < 50 && first.length < 3; i++) { first = await inbox(); await new Promise((r) => setTimeout(r, 100)); }   // another run may be sending them
     ok(first.length === 3 && first.some((s) => s.startsWith('Did your session with Vexa go ahead')) && first.some((s) => /^Your session with Mirae starts at \d\d:00/.test(s)) && first.some((s) => s.includes('was released')), first.join(' | '));
    await job(); ok((await inbox()).length === 3, 'once');
  },
  'on the live site it needs its secret, and nothing pretends': async ({ ok, live }) => { const url = await live(); ok((await fetch(`${url}/api/jobs`, { method: 'POST' })).status === 500, 'refused without one'); },
};
