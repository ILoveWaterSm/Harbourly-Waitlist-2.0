import postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';
import { db, readAs } from './db';

const sql = postgres(process.env.DATABASE_URL!, { max: 4 });
afterAll(async () => { await sql.end(); await db().end(); });
const id = async (username: string) => (await sql`select id from accounts where username = ${username}`)[0]!.id as string;
const kairo = await id('kairo.gg'), snapking = await id('snapking'), mossy = await id('mossy');

let day = 0;
const nextTime = () => new Date(Math.ceil(Date.now() / 3.6e6) * 3.6e6 + ++day * 8.64e7);
const hold = (gamer: string, at: Date) => sql`
  insert into bookings (coach_id, gamer_id, game_id, starts_at, currency, price, platform_fee, hold_expires_at)
  values (${kairo}, ${gamer}, 'mobile-legends', ${at}, 'PHP', 185000, 11100, now() + interval '30 minutes') returning id`;
const move = (booking: string, status: string) => sql`update bookings set status = ${status} where id = ${booking}`;

describe('bookings', () => {
  it('lets only one of two simultaneous holds take an hour', async () => {
    const at = nextTime();
    const results = await Promise.allSettled([hold(snapking, at), hold(mossy, at)]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
  });
  it('frees the hour when a hold runs out', async () => {
    const at = nextTime();
    const [b] = await hold(snapking, at);
    await move(b!.id, 'expired');
    await expect(hold(mossy, at)).resolves.toHaveLength(1);
  });
  it('moves the hour with the booking', async () => {
    const at = nextTime(), later = nextTime();
    const [b] = await hold(snapking, at);
    await move(b!.id, 'confirmed');
    await sql`update bookings set starts_at = ${later} where id = ${b!.id}`;
    await expect(hold(mossy, later)).rejects.toThrow(/taken_hours/);
    await expect(hold(mossy, at)).resolves.toHaveLength(1);
  });
  it('refuses moves the flow does not have, and price changes', async () => {
    const [b] = await hold(snapking, nextTime());
    await expect(move(b!.id, 'completed')).rejects.toThrow(/cannot move/);
    await expect(sql`update bookings set price = 1 where id = ${b!.id}`).rejects.toThrow(/fixed/);
    await move(b!.id, 'expired');
    await expect(move(b!.id, 'confirmed')).rejects.toThrow(/cannot move/);
  });
  it('refuses a price under the floor', async () => {
    await expect(sql`update coach_games set price = 42900 where coach_id = ${kairo}`).rejects.toThrow(/floor/);
  });
});

describe('who can read what', () => {
  it('visitors see coaches but no private details', async () => {
    const coaches = await readAs(null, (tx) => tx`select * from public_coaches`);
    expect(coaches).toHaveLength(15);
    expect(coaches.find((c) => c.username === 'kairo.gg')).toMatchObject({ rating: '4.9', review_count: 57 });
    for (const c of coaches) expect(Object.keys(c)).not.toEqual(expect.arrayContaining(['phone']));
    for (const t of ['accounts', 'coaches', 'bookings', 'payments', 'messages'])
      await expect(readAs(null, (tx) => tx.unsafe(`select * from ${t}`))).rejects.toThrow(/permission denied/);
  });
  it('people see their own bookings only, and coaches not unpaid ones', async () => {
    const [b] = await hold(snapking, nextTime());
    const seen = (who: string) => readAs(who, (tx) => tx`select id from bookings where id = ${b!.id}`);
    expect(await seen(snapking)).toHaveLength(1);
    expect(await seen(mossy)).toHaveLength(0);
    expect(await seen(kairo)).toHaveLength(0);
    await move(b!.id, 'confirmed');
    expect(await seen(kairo)).toHaveLength(1);
  });
  it('nobody signed in can reach payments, or write', async () => {
    await expect(readAs(snapking, (tx) => tx`select * from payments`)).rejects.toThrow(/permission denied/);
    await expect(sql.begin(async (tx) => {
      await tx.unsafe('set local role authenticated');
      await tx`update accounts set username = 'x' where true`;
    })).rejects.toThrow(/permission denied/);
  });
  it('every table has row-level security on', async () => {
    expect(await sql`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`).toHaveLength(0);
  });
});
