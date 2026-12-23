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
  it('visitors and members hold only the reads on this list', async () => {
    const everyone = ['countries', 'currencies', 'games', 'public_availability', 'public_coach_games', 'public_coaches', 'public_reviews', 'public_showcase', 'public_taken_hours'];
    const members = ['accounts', 'attendance', 'availability', 'booking_people', 'coach_games', 'coaches', 'dispute_files', 'disputes', 'messages', 'reschedules', 'reviews', 'showcase', 'uploads'];
    const held = await sql`
      select r.role, c.relname as name, p.privilege_type as can
      from pg_class c cross join lateral aclexplode(coalesce(c.relacl, acldefault(case c.relkind when 'S' then 's' else 'r' end::"char", c.relowner))) p
      join (values ('anon'), ('authenticated'), ('public')) r(role) on p.grantee = coalesce((select oid from pg_roles where rolname = r.role), 0)
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
      union all
      select r.role, c.relname || '.' || a.attname, p.privilege_type
      from pg_attribute a join pg_class c on c.oid = a.attrelid cross join lateral aclexplode(a.attacl) p
      join (values ('anon'), ('authenticated'), ('public')) r(role) on p.grantee = coalesce((select oid from pg_roles where rolname = r.role), 0)
      where c.relnamespace = 'public'::regnamespace`;
    const list = (role: string) => held.filter((h) => h.role === role).map((h) => `${h.can} ${h.name}`).sort();
    expect(list('public')).toEqual([]);
    expect(list('anon')).toEqual(everyone.map((n) => `SELECT ${n}`).sort());
    // Bookings go column by column: never the fee, the total, the refund, or what we know about the payment.
    const booking = (await sql`select attname from pg_attribute where attrelid = 'bookings'::regclass and attnum > 0`).map((a) => a.attname).filter((n) => !['platform_fee', 'total', 'gamer_refund', 'payment_finishing'].includes(n));
    expect(list('authenticated')).toEqual([...everyone, ...members, ...booking.map((n) => `bookings.${n}`)].map((n) => `SELECT ${n}`).sort());
  });
  it('visitors and members can run no function, and new things start closed', async () => {
    const open = () => sql`
      select r.role, p.proname from pg_proc p, (values ('anon'), ('authenticated')) r(role)
      where p.pronamespace = 'public'::regnamespace and has_function_privilege(r.role, p.oid, 'execute')`;
    expect(await open()).toEqual([]);
    await sql.begin(async (tx) => {
      await tx.unsafe('create table public.fresh (id serial); create function public.fresh_fn() returns int language sql as $$ select 1 $$');
      const [can] = await tx`
        select has_table_privilege('authenticated', 'public.fresh', 'select') as read, has_sequence_privilege('anon', 'public.fresh_id_seq', 'usage') as count,
               has_function_privilege('anon', 'public.fresh_fn()', 'execute') as run`;
      expect(can).toEqual({ read: false, count: false, run: false });
      await tx.unsafe('drop table public.fresh; drop function public.fresh_fn()');
    });
  });
  it('only the team’s own login can reach what the team runs', async () => {
    const roles = await sql`select r as role, has_schema_privilege(r, 'team', 'usage') as inside from unnest(array['anon', 'authenticated', 'service_role']) r`;
    expect(roles.every((r) => !r.inside)).toBe(true);
    expect(await sql`select p.proname from pg_proc p, unnest(array['anon', 'authenticated']) r where p.pronamespace = 'team'::regnamespace and has_function_privilege(r, p.oid, 'execute')`).toEqual([]);
    expect(await sql`select c.relname from pg_class c, unnest(array['anon', 'authenticated']) r where c.relnamespace = 'team'::regnamespace and c.relkind = 'v' and has_table_privilege(r, c.oid, 'select')`).toEqual([]);
    await expect(sql.begin(async (tx) => { await tx.unsafe('set local role authenticated'); await tx`select team.refund(gen_random_uuid())`; })).rejects.toThrow(/permission denied for schema team/);
  });
  it('every table has row-level security on', async () => {
    expect(await sql`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`).toHaveLength(0);
  });
});
