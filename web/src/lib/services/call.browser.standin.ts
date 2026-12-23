import { NOBODY, type Call, type Listeners, type Person, type View } from './call.browser';
import type { Ticket } from './calls';
import type { Beat, Beaten } from './calls.standin';

/** A still picture in place of the other person's camera or screen, which the stand-in doesn't carry. */
function pretendPicture(words: string) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 }), g = canvas.getContext('2d')!;
  const track = canvas.captureStream(5).getVideoTracks()[0]!;
  const draw = () => { g.fillStyle = 'midnightblue'; g.fillRect(0, 0, 1280, 720); g.fillStyle = 'white'; g.font = '48px sans-serif'; g.textAlign = 'center'; g.fillText(words, 640, 370); };
  draw(); const t = setInterval(() => (track.readyState === 'live' ? draw() : clearInterval(t)), 500);
  return track;
}

/** Pretends to be LiveKit in the browser. The devices are real; the other person is only known from what they last reported. */
export async function standInCall({ url, token }: Ticket, on: Listeners): Promise<Call> {
  const visit = crypto.randomUUID();
  let link: View['link'] = 'on', left = false, nudges = 0, heard: number | null = null, them: Person = NOBODY, timer: ReturnType<typeof setTimeout> | undefined;
  const mine: { mic: MediaStreamTrack | null; camera: MediaStreamTrack | null; screen: MediaStreamTrack | null } = { mic: null, camera: null, screen: null };
  const change = () => { if (!left) on.change({ link, silent: false, me: { here: true, mic: !!mine.mic, speaking: false, camera: mine.camera, screen: mine.screen }, them }); };
  const body = (bye = false) => JSON.stringify({ token, visit, mic: !!mine.mic, camera: !!mine.camera, screen: !!mine.screen, nudges, bye } satisfies Beat);
  const stop = () => { clearTimeout(timer); for (const k of ['mic', 'camera', 'screen'] as const) { mine[k]?.stop(); mine[k] = null; } them.camera?.stop(); them.screen?.stop(); };

  async function beat() {
    clearTimeout(timer);
    const res = await fetch(url, { method: 'POST', body: body(), signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error(`The pretend call answered ${res.status}`);
    const { gone, them: t } = await res.json() as Beaten;
    if (left) return;
    if (gone) { link = gone === 'switched' ? 'elsewhere' : 'lost'; stop(); them = NOBODY; change(); return; }
    const picture = (was: MediaStreamTrack | null, now: boolean, words: string) => (now ? was ?? pretendPicture(words) : (was?.stop(), null));
    them = { here: t.here, mic: t.mic, speaking: t.mic, camera: picture(them.camera, t.camera, 'A pretend camera'), screen: picture(them.screen, t.screen, 'A pretend shared screen') };
    link = 'on'; change();
    if (heard !== null && t.nudges > heard) on.nudged();
    heard = t.nudges;
  }
  const loop = async () => {
    if (left || link === 'lost' || link === 'elsewhere') return;
    try { await beat(); } catch { link = 'reconnecting'; change(); }
    clearTimeout(timer); timer = setTimeout(loop, 400);
  };
  await beat(); timer = setTimeout(loop, 400);
  const bye = () => navigator.sendBeacon(url, body(true));
  addEventListener('pagehide', bye);

  async function use(kind: 'mic' | 'camera' | 'screen', want: boolean, get: () => Promise<MediaStream>) {
    if (want && !mine[kind]) {
      const track = (await get()).getTracks()[0]!;
      if (left) { track.stop(); return; }
      mine[kind] = track; track.onended = () => { if (mine[kind] === track) { mine[kind] = null; change(); } };
    }
    if (!want) { mine[kind]?.stop(); mine[kind] = null; }
    change();
  }
  return {
    mic: (want) => use('mic', want, () => navigator.mediaDevices.getUserMedia({ audio: true })),
    camera: (want) => use('camera', want, () => navigator.mediaDevices.getUserMedia({ video: true })),
    screen: (want) => use('screen', want, () => navigator.mediaDevices.getDisplayMedia({ video: true })),
    async sound() {},
    nudge() { nudges++; },
    leave() { left = true; bye(); removeEventListener('pagehide', bye); stop(); },
  };
}
