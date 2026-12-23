import { DisconnectReason } from '@livekit/protocol';
import { AccessToken, RoomServiceClient, ServerError, TrackSource, WebhookReceiver } from 'livekit-server-sdk';
import { MINUTE } from '../time';
import { standInCalls } from './calls.standin';
import { pick } from './standin';

/** Calls between two people. The room is named after the booking, and each person after their account. The browser's half is call.browser.ts. */
export type Calls = {
  name: 'livekit' | 'test';
  /** Lets one person into the room. Only good for a few minutes; once in, they stay in. */
  ticket(p: { room: string; who: string; name: string; until: Date }): Promise<Ticket>;
  /** Ends the call for everyone in it. Fine if nobody is. */
  close(room: string): Promise<void>;
  /** Reads a message sent to /api/calls/<name>. Throws BadCallMessage if the provider didn't send it; null if it isn't about anything we act on. */
  read(body: string, headers: Headers): Promise<CallMessage | null>;
};
export type Ticket = { service: Calls['name']; url: string; token: string };
export type Leaving = 'left' | 'dropped' | 'switched' | 'closed';
/** They can come twice, late, or in the wrong order. `visit` is the provider's id for one person's one stay. */
export type CallMessage =
  | { about: 'joined'; room: string; who: string; visit: string; at: Date }
  | { about: 'left'; room: string; who: string; visit: string; joined: Date; at: Date; how: Leaving }
  | { about: 'over'; room: string; at: Date };
export class BadCallMessage extends Error {}

export function calls(): Calls {
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
  return pick('Calls', { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret }, () => livekitCalls(url!, key!, secret!), standInCalls);
}

/** How long someone has to use a ticket. LiveKit only checks it on the way in, and advises 10 minutes or less. */
const TICKET = 5 * MINUTE;

/** LiveKit. `url` is the project's address, wss://<project>.livekit.cloud. */
export function livekitCalls(url: string, key: string, secret: string): Calls {
  const rooms = new RoomServiceClient(url.replace(/^ws/, 'http'), key, secret, { requestTimeout: 10 }), receiver = new WebhookReceiver(key, secret);
  return {
    name: 'livekit',
    async ticket({ room, who, name, until }) {
      const token = new AccessToken(key, secret, { identity: who, name, ttl: Math.max(1, Math.ceil(Math.min(TICKET, until.getTime() - Date.now()) / 1000)) });
      token.addGrant({ roomJoin: true, room, canSubscribe: true, canPublishData: true, canPublishSources: [TrackSource.MICROPHONE, TrackSource.CAMERA, TrackSource.SCREEN_SHARE] });
      return { service: 'livekit', url, token: await token.toJwt() };
    },
    async close(room) {
      try { await rooms.deleteRoom(room); } catch (e) { if (!(e instanceof ServerError && e.code === 'not_found')) throw e; }
    },
    async read(body, headers) {
      let e: Awaited<ReturnType<WebhookReceiver['receive']>>;
      try { e = await receiver.receive(body, headers.get('authorization') ?? ''); } catch (why) { throw new BadCallMessage(String(why)); }
      const room = e.room?.name, p = e.participant, at = new Date(Number(e.createdAt) * 1000);
      if (!room) return null;
      if (e.event === 'room_finished') return { about: 'over', room, at };
      if (!p) return null;
      const joined = new Date(Number(p.joinedAtMs) || Number(p.joinedAt) * 1000 || at.getTime());
      if (e.event === 'participant_joined') return { about: 'joined', room, who: p.identity, visit: p.sid, at: joined };
      if (e.event === 'participant_left') return { about: 'left', room, who: p.identity, visit: p.sid, joined, at: at < joined ? joined : at, how: LEAVING[p.disconnectReason] ?? 'dropped' };
      return null;       // participant_connection_aborted: they never got in
    },
  };
}
/** Anything not listed is a lost connection. */
const LEAVING: Partial<Record<DisconnectReason, Leaving>> = {
  [DisconnectReason.CLIENT_INITIATED]: 'left', [DisconnectReason.DUPLICATE_IDENTITY]: 'switched',
  [DisconnectReason.ROOM_DELETED]: 'closed', [DisconnectReason.ROOM_CLOSED]: 'closed', [DisconnectReason.PARTICIPANT_REMOVED]: 'closed',
};
