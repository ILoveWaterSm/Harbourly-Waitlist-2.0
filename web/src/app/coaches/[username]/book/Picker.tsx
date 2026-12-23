'use client';
import { useEffect, useRef, useState } from 'react';
import { useForm } from '@/app/(account)/useForm';
import { Button, TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Choice } from '@/components/Field';
import { Icon } from '@/components/Icon';
import { Notice } from '@/components/Notice';
import { Avatar } from '@/components/Person';
import { percent, PLATFORM_FEE } from '@/lib/money';
import { withNext } from '@/lib/next';
import type { Week } from '@/lib/time';
import { hold, type HoldState } from './actions';
import { bookHref } from './href';
import s from './page.module.css';
import { PhoneCheck } from './PhoneCheck';

export type GameChoice = { id: string; name: string; rank: string; price: string; own: string | null };
type Props = {
  coach: { username: string; name: string; avatar: string | null }; games: GameChoice[]; first: { game: string; at: string }; weeks: Week[]; zone: string;
  names: Record<string, string>; next: string; gone: { at: string; when: string } | null; guest: boolean; phone: string | null; holdFor: string; resendWait: number;
};

/** Game, week and time, with what they add up to beside them. */
export function Picker({ coach, games, first, weeks, zone, names, next, gone, guest, phone, holdFor, resendWait }: Props) {
  const { state, busy, problems, form } = useForm<HoldState>(hold);
  const weekOf = (at: string) => weeks.findIndex((w) => w.days.some((d) => d.times.some((t) => t.at === at)));
  const [gameId, setGame] = useState(first.game), [picked, pick] = useState(first.at), [shown, show] = useState(Math.max(0, weekOf(first.at)));
  const at = names[picked] ? picked : '', game = games.find((g) => g.id === gameId) ?? games[0]!, week = weeks[Math.min(shown, weeks.length - 1)]!;
  const lost = 'lost' in state ? state.lost : undefined, title = useRef<HTMLHeadingElement>(null);
  // Their words for a time that has since left the list.
  const [said, remember] = useState<Record<string, string>>({});
  useEffect(() => { if (lost) { title.current?.scrollIntoView({ block: 'start' }); pick((p) => (p === lost.at ? '' : p)); } }, [lost]);
  const choose = (time: string) => { pick(time); remember((r) => ({ ...r, [time]: names[time]!.replace(/–\d\d:\d\d/, '') })); };
  const missed = lost ? { when: said[lost.at] ?? names[lost.at]?.replace(/–\d\d:\d\d/, '') ?? gone?.when ?? 'That time', taken: lost.taken } : gone && !at ? { when: gone.when, taken: true } : null;
  const nextWeek = weeks.findIndex((w) => w.free > 0);
  const href = bookHref(coach.username, game.id, at ? new Date(at) : undefined, true);

  return (
    <form {...form} className={s.split}>
      <input type="hidden" name="coach" value={coach.username} />
      {games.length === 1 && <input type="hidden" name="game" value={game.id} />}
      <div className={s.choices}>
        {state.error && <Notice warn>{state.error}</Notice>}
        {games.length > 1 && (
          <fieldset className={s.set}>
            <legend><h2>Choose a game</h2></legend>
            <div className={s.games}>{games.map((g) => (
              <Choice key={g.id} name="game" value={g.id} title={g.name} checked={g.id === game.id} onChange={() => setGame(g.id)}>{g.rank}<br />{g.own && '≈ '}{g.price} a session</Choice>
            ))}</div>
          </fieldset>
        )}
        <section className={s.set} aria-labelledby="times">
          <h2 id="times" ref={title}>Choose a time</h2>
          {missed && <Notice warn title={missed.taken ? 'That time was just booked' : 'That time can’t be booked any more'}>{missed.when} is no longer free. Choose another time.</Notice>}
          <Card flush>
            <div className={s.week}>
              <button type="button" className={s.turn} aria-label="Earlier times" disabled={shown === 0} onClick={() => show(shown - 1)}><Icon name="chevron-left" /></button>
              <p aria-live="polite"><b>{week.label}</b><span>Times in {zone}</span></p>
              <button type="button" className={s.turn} aria-label="Later times" disabled={shown >= weeks.length - 1} onClick={() => show(shown + 1)}><Icon name="chevron-right" /></button>
            </div>
            {week.free > 0 ? (
              <ul>{week.days.map((d) => (
                <li key={d.label} className={s.day}>
                  <span className={s.date}>{d.label}</span>
                  {d.times.length === 0 ? <span className={s.none}>No free times</span> : (
                    <div className={s.times} role="group" aria-label={d.label}>{d.times.map((t) => (
                      <label key={t.at} className={s.time}><input type="radio" name="at" value={t.at} checked={t.at === at} onChange={() => choose(t.at)} aria-label={`${d.label}, ${t.clock}`} /><span>{t.clock}</span></label>
                    ))}</div>
                  )}
                </li>
              ))}</ul>
            ) : (
              <div className={s.empty}>
                <h3>{shown === 0 ? `${coach.name} has no free times this week` : 'No free times these days'}</h3>
                <p>The next free time is {next}.</p>
                <Button look="secondary" small onClick={() => show(nextWeek)}>{nextWeek === shown + 1 ? 'Go to next week' : `Go to ${weeks[nextWeek]!.label}`}</Button>
              </div>
            )}
          </Card>
          {/* The chosen time still counts while another week is on show. */}
          {at && weekOf(at) !== shown && <input type="hidden" name="at" value={at} />}
        </section>
      </div>
      <aside className={s.summary}>
        <Card lit as="section">
          <h2 className={s.sumTitle}>Your session</h2>
          <p className={s.with}><Avatar name={coach.name} src={coach.avatar} size={36} /><b>{coach.name}</b></p>
          <dl className={s.facts}>
            <div><dt>Game</dt><dd>{game.name}</dd></div>
            <div><dt>Time</dt><dd>{at ? names[at] : <span className={s.none}>Not chosen yet</span>}</dd></div>
            <div><dt>Length</dt><dd>1 hour</dd></div>
            <div><dt>Price</dt><dd>{game.own && '≈ '}{game.price}{game.own && <span className={s.own}> ({game.own})</span>}</dd></div>
          </dl>
          <p className={s.small}>Plus a {percent(PLATFORM_FEE)} platform fee, shown at checkout.</p>
          {phone && !guest ? <PhoneCheck last={phone} wait={resendWait} /> : <>
            <Button type="submit" block busy={busy} disabled={!at}>{guest ? 'Log in to continue' : busy ? 'Holding your time…' : 'Continue to checkout'}</Button>
            <p className={s.small} id="at-error">{problems.at ?? (!at ? 'Choose a time to continue.'
              : guest ? `We’ll bring you back to this time after you log in. It’s held once you continue to checkout.`
              : `We’ll hold this time for ${holdFor} while you pay. Nothing is charged yet.`)}</p>
            {guest && at && <p className={s.small}>New to Harbourly? <TextLink href={withNext('/signup', href)}>Sign up</TextLink></p>}
          </>}
        </Card>
      </aside>
    </form>
  );
}
