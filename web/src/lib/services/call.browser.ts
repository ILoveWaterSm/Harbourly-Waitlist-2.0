import type { Ticket } from './calls';

/** The browser's half of a call: connects with a ticket from the server, sends sound and pictures, and says how things stand. */
export type Person = { here: boolean; mic: boolean; speaking: boolean; camera: MediaStreamTrack | null; screen: MediaStreamTrack | null };
export type View = {
  /** 'lost': gone for good, so join again with a new ticket. 'elsewhere': the same person joined on another device. */
  link: 'on' | 'reconnecting' | 'lost' | 'elsewhere';
  /** The browser won't play sound until something is pressed. */
  silent: boolean;
  me: Person; them: Person;
};
export type Call = {
  /** These throw what the browser throws when a device is blocked, missing or busy. */
  mic(on: boolean): Promise<void>;
  camera(on: boolean): Promise<void>;
  screen(on: boolean): Promise<void>;
  /** From a button press: lets sound play. */
  sound(): Promise<void>;
  /** Tells the other browser that something changed on the server. It may not arrive. */
  nudge(): void;
  leave(): void;
};
export type Listeners = { change(view: View): void; nudged(): void };
export const NOBODY: Person = { here: false, mic: false, speaking: false, camera: null, screen: null };

export const joinCall = async (ticket: Ticket, on: Listeners): Promise<Call> =>
  (ticket.service === 'livekit' ? livekitCall(ticket, on) : (await import('./call.browser.standin')).standInCall(ticket, on));

/** LiveKit, loaded only when a call starts. It reconnects by itself after short breaks. */
export async function livekitCall({ url, token }: Pick<Ticket, 'url' | 'token'>, on: Listeners): Promise<Call> {
  const { DisconnectReason, Room, RoomEvent, ScreenSharePresets, Track } = await import('livekit-client');
  const room = new Room();
  let link: View['link'] = 'on', left = false;

  const person = (p: InstanceType<typeof Room>['localParticipant'] | ReturnType<typeof other>): Person => {
    if (!p) return NOBODY;
    const picture = (source: (typeof Track.Source)['Camera' | 'ScreenShare']) => { const pub = p.getTrackPublication(source); return pub && !pub.isMuted ? pub.track?.mediaStreamTrack ?? null : null; };
    return { here: true, mic: p.isMicrophoneEnabled, speaking: p.isSpeaking && p.isMicrophoneEnabled, camera: picture(Track.Source.Camera), screen: picture(Track.Source.ScreenShare) };
  };
  const other = () => [...room.remoteParticipants.values()][0];
  const change = () => { if (!left) on.change({ link, silent: !room.canPlaybackAudio, me: person(room.localParticipant), them: person(other()) }); };

  for (const e of [
    RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.TrackUnpublished, RoomEvent.LocalTrackPublished,
    RoomEvent.LocalTrackUnpublished, RoomEvent.ActiveSpeakersChanged, RoomEvent.AudioPlaybackStatusChanged,
  ] as const) room.on(e, change);
  room.on(RoomEvent.TrackSubscribed, (track) => { if (track.kind === Track.Kind.Audio) document.body.append(track.attach()); change(); });
  room.on(RoomEvent.TrackUnsubscribed, (track) => { track.detach().forEach((el) => el.remove()); change(); });
  room.on(RoomEvent.Reconnecting, () => { link = 'reconnecting'; change(); });
  room.on(RoomEvent.Reconnected, () => { link = 'on'; change(); });
  room.on(RoomEvent.Disconnected, (why) => { link = why === DisconnectReason.DUPLICATE_IDENTITY ? 'elsewhere' : 'lost'; change(); });
  room.on(RoomEvent.DataReceived, () => { if (!left) on.nudged(); });

  await room.connect(url, token);
  change();
  return {
    async mic(want) { await room.localParticipant.setMicrophoneEnabled(want); },
    async camera(want) { await room.localParticipant.setCameraEnabled(want); },
    // 30 pictures a second, because it's usually a game or a replay.
    async screen(want) { await room.localParticipant.setScreenShareEnabled(want, { resolution: ScreenSharePresets.h1080fps30.resolution }, { screenShareEncoding: ScreenSharePresets.h1080fps30.encoding }); },
    async sound() { await room.startAudio(); change(); },
    nudge() { room.localParticipant.publishData(new Uint8Array([1]), { reliable: true }).catch(() => {}); },
    leave() { left = true; void room.disconnect(); },
  };
}
