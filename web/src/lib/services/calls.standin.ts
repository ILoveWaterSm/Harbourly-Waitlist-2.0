import { createHmac } from 'node:crypto';
import { db } from '../db';
import { BadCallMessage, type CallMessage, type Calls, type Leaving } from './calls';
import { standInsAllowed } from './standin';

const sign = (body: string) => createHmac('sha256', 'harbourly-test').update(body).digest('base64url');
type Said = Omit<CallMessage, 'at' | 'joined'> & { at: string; joined?: string };

/** Pretends to be LiveKit: who is in which call is kept in standin.calls, and no sound or picture travels. Never runs on the live site. */
export function standInCalls(): Calls {
  if (!standInsAllowed()) throw new Error('The call stand-in cannot run here');
  return {
    name: 'test',
    async ticket({ room, who }) { const pass = `${room}.${who}`; return { service: 'test', url: `/test-call/${room}`, token: `${pass}.${sign(pass)}` }; },
    async close(room) { await db()`update standin.calls set how = 'closed' where room = ${room} and how is null`; },
    async read(body, headers) {
      if (headers.get('x-test-signature') !== sign(body)) throw new BadCallMessage('Wrong signature');
      const m = JSON.parse(body) as Said;
      return { ...m, at: new Date(m.at), ...(m.joined && { joined: new Date(m.joined) }) } as CallMessage;
    },
  };
}

export type Beat = { token: string; visit: string; mic: boolean; camera: boolean; screen: boolean; nudges: number; bye?: boolean };
export type Beaten = { gone: Leaving | null; them: { here: boolean; mic: boolean; camera: boolean; screen: boolean; nudges: number } };
type Row = { visit: string; who: string; joined_at: Date; how: Leaving | null };
/** Silence for this long counts as a lost connection. */
const SILENT = 2500;

/** The pretend provider's own side: hears from one browser, and gives back what it should see and the signed messages to send. Null for a bad ticket. */
export async function pretendBeat(room: string, b: Beat, now: Date) {
  if (!standInsAllowed()) throw new Error('The call stand-in cannot run here');
  const [of, who, signature] = b.token.split('.');
  if (of !== room || !who || signature !== sign(`${of}.${who}`)) return null;
  return db().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${room}))`;
    const messages: { body: string; headers: Record<string, string> }[] = [];
    const tell = (m: CallMessage) => { const body = JSON.stringify(m); messages.push({ body, headers: { 'x-test-signature': sign(body) } }); };
    const end = (rows: Row[]) => rows.forEach((r) => tell({ about: 'left', room, who: r.who, visit: r.visit, joined: r.joined_at, at: now < r.joined_at ? r.joined_at : now, how: r.how! }));
    end(await tx<Row[]>`update standin.calls set how = 'dropped' where room = ${room} and how is null and visit <> ${b.visit} and seen_at < clock_timestamp() - ${SILENT} * interval '1 millisecond' returning *`);
    const [known] = await tx<Row[]>`select * from standin.calls where visit = ${b.visit}`;
    if (!known && !b.bye) {
      end(await tx<Row[]>`update standin.calls set how = 'switched' where room = ${room} and who = ${who} and how is null returning *`);
      await tx`insert into standin.calls (visit, room, who, joined_at) values (${b.visit}, ${room}, ${who}, ${now})`;
      tell({ about: 'joined', room, who, visit: b.visit, at: now });
    }
    if (known && !known.how && b.bye) end(await tx<Row[]>`update standin.calls set how = 'left' where visit = ${b.visit} returning *`);
    await tx`update standin.calls set seen_at = clock_timestamp(), mic = ${b.mic}, camera = ${b.camera}, screen = ${b.screen}, nudges = ${b.nudges} where visit = ${b.visit} and how is null`;
    const [them] = await tx<Omit<Beaten['them'], 'here'>[]>`select mic, camera, screen, nudges from standin.calls where room = ${room} and who <> ${who} and how is null`;
    return { messages, answer: { gone: known?.how ?? null, them: them ? { here: true, ...them } : { here: false, mic: false, camera: false, screen: false, nudges: 0 } } satisfies Beaten };
  }) as Promise<{ messages: { body: string; headers: Record<string, string> }[]; answer: Beaten }>;
}
