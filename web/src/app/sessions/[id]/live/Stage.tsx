'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { Button, ButtonLink } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { Avatar } from '@/components/Person';
import type { Live } from '@/lib/live';
import type { Person } from '@/lib/services/call.browser';
import type { Role } from '@/lib/sessions';
import { noShowFrom } from '@/lib/time';
import type { Trouble, useCall } from './useCall';
import s from './room.module.css';

export type Who = { name: string; avatar: string | null };
const NAMES = { mic: 'microphone', camera: 'camera' };

function Video({ track, mirror, whole, label }: { track: MediaStreamTrack; mirror?: boolean; whole?: boolean; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { const v = ref.current!; v.srcObject = new MediaStream([track]); v.play().catch(() => {}); return () => { v.srcObject = null; }; }, [track]);
  return <video ref={ref} className={[s.video, mirror && s.mirror, whole && s.whole].filter(Boolean).join(' ')} muted autoPlay playsInline aria-label={label} />;
}

/** One person: their camera, or their picture with a green ring while they speak. */
function Tile({ who, p, you, small }: { who: Who; p: Person; you?: boolean; small?: boolean }) {
  return (
    <div className={[s.tile, p.speaking && s.speaking, small && s.mini].filter(Boolean).join(' ')}>
      {p.camera ? <Video track={p.camera} mirror={you} label={you ? 'Your camera' : `${who.name}’s camera`} /> : <span className={s.face}><Avatar name={who.name} src={who.avatar} size={small ? 44 : 96} /></span>}
      <p className={s.name}>{!p.mic && p.here && <><Icon name="mic-off" size={15} /><span className="sr">Muted: </span></>}<span>{who.name}</span>{you && <small>You</small>}</p>
    </div>
  );
}
/** Holds someone's place with a few words: not here yet, dropped out, or a blocked device. */
function Words({ alert, title, children, action }: { alert?: boolean; title: string; children: ReactNode; action?: ReactNode }) {
  return <div className={`${s.tile} ${alert ? s.alerting : s.empty}`} role={alert ? 'alert' : undefined}><h2>{title}</h2><p>{children}</p>{action && <div className={s.pair}>{action}</div>}</div>;
}
const deviceTrouble = (device: 'mic' | 'camera', t: Trouble) => {
  const name = NAMES[device], still = device === 'mic' ? ' You can still listen and chat.' : ' The call carries on without it.';
  return t === 'blocked' ? { title: `Your browser blocked the ${name}`, text: `Allow ${name} access for Harbourly in your browser’s site settings, then try again.${still}` }
    : t === 'missing' ? { title: `No ${name} found`, text: `Plug one in or switch it on, then try again.${still}` }
    : { title: `Your ${name} isn’t answering`, text: `Another app may be using it. Close that app, then try again.${still}` };
};

export function Stage({ call, role, me, them, live, now, start, clock, report }: {
  call: ReturnType<typeof useCall>; role: Role; me: Who; them: Who; live: Live; now: number; start: number; clock: (t: number) => string; report: string;
}) {
  const { view, link, trouble } = call, close = clock(start + 3600_000), shared = view?.them.screen ?? null, sharing = !!view?.me.screen;
  const mine: Person = view?.me ?? { here: true, mic: true, speaking: false, camera: null, screen: null };

  const failing = trouble.camera ? 'camera' : trouble.mic ? 'mic' : null;
  const left = failing ? (() => {
    const { title, text } = deviceTrouble(failing, trouble[failing]!);
    return <Words alert title={title} action={<><Button look="secondary" small onClick={() => call.turn(failing, true)}><Icon name="refresh" size={17} />Try again</Button>{failing === 'camera' && <Button look="secondary" small onClick={() => call.clear('camera')}>Not now</Button>}</>}>{text}</Words>;
  })() : <Tile who={me} p={mine} you small={!!shared || sharing} />;

  const absent = () => {
    const last = live.comings.filter((c) => !c.mine).at(-1), late = noShowFrom(new Date(start)).getTime();
    if (now < start) return last?.what === 'left' || last?.what === 'dropped'
      ? <Words title={last.what === 'left' ? `${them.name} left` : `${them.name} lost connection`}>They can come back at any time. The session starts at {clock(start)}.</Words>
      : <Words title={`Waiting for ${them.name}`}>The session starts at {clock(start)}. You can chat while you wait.</Words>;
    if (live.came) return <Words title={last?.what === 'left' ? `${them.name} left` : `${them.name} lost connection`}>{them.name} can rejoin until {close}. The session keeps running.</Words>;
    if (role === 'coach') return <Words title={`${them.name} hasn’t joined`}>If {them.name} doesn’t join, you can report it after the session. You’d be paid half your price, less Harbourly’s commission.</Words>;
    return now >= late
      ? <Words title={`${them.name} hasn’t joined`} action={<ButtonLink look="secondary" small href={report}><Icon name="flag" size={17} />Report a no-show</ButtonLink>}>The session started at {clock(start)}. You can keep waiting until {close}, or report a no-show.</Words>
      : <Words title={`${them.name} hasn’t joined yet`}>The session started at {clock(start)}. If {them.name} isn’t here by {clock(late)}, you can report a no-show.</Words>;
  };
  const right = view?.them.here ? <Tile who={them} p={view.them} small={!!shared || sharing} /> : absent();

  return (
    <main className={s.stage} aria-label="Call">
      {shared || sharing ? (
        <div className={s.share}>
          <div className={s.screen}>{shared ? <><Video track={shared} whole label={`${them.name}’s screen`} /><p className={s.whose}>{them.name}’s screen</p></> : <div className={s.own}><h2>You’re sharing your screen</h2><p>{them.name} sees what you chose to share, until you press Stop sharing.</p></div>}</div>
          <div className={s.strip}>{left}{right}</div>
        </div>
      ) : <div className={s.tiles}>{left}{right}</div>}
      {link === 'on' && view?.silent && <div className={s.sound} role="alert"><p>Your browser is holding back the sound.</p><Button look="secondary" small onClick={call.sound}>Turn on sound</Button></div>}
      {link !== 'on' && (
        <div className={s.over} role="status">
          {(link === 'joining' || link === 'back') && <span className={s.spinner} aria-hidden="true" />}
          {link === 'joining' ? <h2>Joining the call…</h2>
            : link === 'back' ? <><h2>Reconnecting…</h2><p>Your connection dropped. You’ll be back in the call as soon as it returns. The session runs until {close}.</p></>
            : link === 'failed' ? <><h2>We can’t connect the call</h2><p>We’ll keep trying. Check your internet connection, and use the chat in the meantime.</p><Button look="secondary" small onClick={call.again}>Try now</Button></>
            : <><h2>You joined on another device</h2><p>The call can be open in one place at a time.</p><Button look="secondary" small onClick={call.again}>Use this one instead</Button></>}
        </div>
      )}
    </main>
  );
}
