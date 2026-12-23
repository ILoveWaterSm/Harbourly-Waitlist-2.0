'use client';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/Button';
import { Icon, type IconName } from '@/components/Icon';
import type { Live } from '@/lib/live';
import type { Role } from '@/lib/sessions';
import { endOf, endReminder, formatClock, zoneName } from '@/lib/time';
import { CallClock } from './CallClock';
import { Chat } from './Chat';
import { Stage, type Who } from './Stage';
import { useCall, type Device } from './useCall';
import { useLive } from './useLive';
import s from './room.module.css';

type Props = { id: string; role: Role; path: string; game: string; zone: string; start: number; first: Live; me: Who; them: Who };
/** The live session: the call, the chat beside it, and the hour running down. The server decides everything but the call's sound and pictures. */
export function Room({ id, role, path, game, zone, start, first, me, them }: Props) {
  const router = useRouter(), refresh = useCallback(() => router.refresh(), [router]);
  const { live, waiting, now: serverNow, look, say, end, ticket, tell } = useLive(id, first, refresh);
  const call = useCall({ ticket, nudged: look, yields: role === 'gamer' }), { view, link, trouble, busy } = call, on = link === 'on';
  const [now, setNow] = useState(first.now), [asking, setAsking] = useState(false), [stuck, setStuck] = useState(false), [canShare, setCanShare] = useState<boolean | null>(null);
  const looked = useRef(0), close = endOf(new Date(start)).getTime(), clock = (t: number) => `${formatClock(new Date(t), zone)} ${zoneName(zone)}`;
  useEffect(() => { tell.current = call.nudge; });

  useEffect(() => {
    // Phones and tablets can't share a screen, whatever their browser says.
    setCanShare(!!navigator.mediaDevices && 'getDisplayMedia' in navigator.mediaDevices && !matchMedia('(pointer: coarse) and (hover: none)').matches);
    void look();
  }, [look]);
  useEffect(() => {
    const tick = () => {
      const t = serverNow(), gap = t >= close ? 1000 : on ? 8000 : 3000;
      setNow(t);
      if (performance.now() - looked.current >= gap) { looked.current = performance.now(); void look(); }
    };
    const t = setInterval(tick, 250);
    const back = () => { if (!document.hidden) void look(); };
    document.addEventListener('visibilitychange', back); addEventListener('online', back);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', back); removeEventListener('online', back); };
  }, [serverNow, look, close, on]);

  const seen = !!view?.them.here;
  useEffect(() => {
    // Someone came or went. The provider tells our server separately, a moment before or after, so look twice.
    const soon = [400, 2500].map((ms) => setTimeout(look, ms));
    return () => soon.forEach(clearTimeout);
  }, [on, seen, look]);

  const leave = () => { call.leave(); router.push(path); };
  const finish = async (what: 'ask' | 'withdraw' | 'keep' | 'agree') => { setAsking(false); setStuck(!await end(what)); };
  const canEnd = seen && now >= start, minutes = endReminder(new Date(now), new Date(start)), asked = live.endAsked;
  const control = (device: Device, icon: IconName, label: string, active: boolean, more: { off?: boolean; alert?: boolean; disabled?: boolean; to?: boolean } = {}) => (
    <button type="button" className={[s.control, more.off && s.off, more.alert && s.alert, active && !more.off && device !== 'mic' && s.active].filter(Boolean).join(' ')}
      disabled={!on || busy[device] || more.disabled} onClick={() => call.turn(device, more.to ?? !active)}><Icon name={icon} />{label}</button>
  );
  const mic = !!view?.me.mic, camera = !!view?.me.camera, sharing = !!view?.me.screen;

  return (
    <div className={s.room}>
      <header className={s.bar}>
        <div className={s.title}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width={116} height={30} />
          <div><h1>Session with {them.name}</h1><p>{game}</p></div>
        </div>
        <div className={s.right}>
          <CallClock now={now} start={start} starts={clock(start)} ends={clock(close)} />
          <Button look="secondary" small onClick={leave}>Leave</Button>
        </div>
      </header>

      <div className={s.banner} role="status">
        {asked === 'them' ? <p className={s.note}><span>{them.name} wants to end the session</span><Button look="secondary" small onClick={() => finish('keep')}>Keep going</Button><Button look="warning" small onClick={() => finish('agree')}>End now</Button></p>
          : asked === 'me' ? <p className={s.note}><span>Waiting for {them.name} to agree to end</span><Button look="secondary" small onClick={() => finish('withdraw')}>Withdraw</Button></p>
          : minutes ? <p className={s.note}><Icon name="clock" /><span>{minutes === 1 ? 'Session ends in 1 minute' : `Session ends in ${minutes} minutes, at ${clock(close)}`}</span></p> : null}
      </div>

      <Stage call={call} role={role} me={me} them={them} live={live} now={now} start={start} clock={clock} report={`${path}/report?reason=no-show`} />

      <div className={s.controls}>
        {asking ? (
          <div className={s.confirm} role="group" aria-labelledby="end-title">
            <div><p id="end-title"><b>{canEnd ? 'End the session now?' : 'You can’t end the session yet'}</b></p>
              <p>{canEnd ? `${them.name} will be asked to agree. It ends only when you both do.` : `Ending early takes both of you, once the session has started. To go for now, press Leave: you can come back until ${clock(close)}.`}</p></div>
            <div className={s.pair}><Button look="secondary" onClick={() => setAsking(false)}>{canEnd ? 'Keep going' : 'Close'}</Button>{canEnd && <Button look="warning" onClick={() => finish('ask')}>End session</Button>}</div>
          </div>
        ) : <>
          {trouble.mic ? control('mic', 'mic-off', { blocked: 'Microphone blocked', missing: 'No microphone', busy: 'Microphone busy' }[trouble.mic], false, { alert: true, to: true })
            : control('mic', mic ? 'mic' : 'mic-off', mic ? 'Mute' : busy.mic || !on ? 'Microphone' : 'Unmute', mic, { off: on && !mic && !busy.mic })}
          {control('camera', camera ? 'camera' : 'camera-off', camera ? 'Stop camera' : 'Start camera', camera)}
          {canShare && control('screen', 'screen', sharing ? 'Stop sharing' : view?.them.screen ? `${them.name} is sharing` : 'Share screen', sharing, { disabled: !sharing && !!view?.them.screen })}
          <button type="button" className={`${s.control} ${s.end}`} disabled={!!asked} onClick={() => setAsking(true)}><Icon name="call-end" />End session</button>
          {stuck ? <p className={s.small} role="alert">That didn’t get through. Check your connection, then try again.</p>
            : trouble.screen ? <p className={s.small} role="alert">Your computer didn’t let the browser share the screen. Check its privacy settings, then try again.</p>
            : canShare === false && <p className={s.small}>To share your screen, join from a computer.</p>}
        </>}
      </div>

      <Chat live={live} waiting={waiting} name={them.name} zone={zone} say={say} />
    </div>
  );
}
