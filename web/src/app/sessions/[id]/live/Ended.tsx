import { ButtonLink, TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Avatar, Flag } from '@/components/Person';
import { Shell } from '@/components/Shell';
import { Status } from '@/components/Status';
import { imageUrl } from '@/lib/images';
import { formatExact, payout, type Currency } from '@/lib/money';
import { sessionPath, type Role, type Session } from '@/lib/sessions';
import { endOf, formatClock, formatSession, formatTime, inWords, LIMITS, zoneName } from '@/lib/time';
import type { Viewer } from '@/lib/viewer';
import s from '../../sessions.module.css';

/** Where both people land when the session ends. Confirming and reporting are steps on their own pages. */
export function Ended({ viewer, role, b, currency }: { viewer: Viewer; role: Role; b: Session; currency: Currency }) {
  const zone = viewer.zone, path = sessionPath(role, b.id), ended = b.endedAt ?? endOf(b.startsAt), by = b.releaseAt && formatTime(b.releaseAt, zone), gamer = role === 'gamer';
  return (
    <Shell viewer={viewer} focus>
      <div className={s.head}><h1>The session has ended</h1><Status status={b.status} /></div>
      <p className={s.lead}>Your session with {b.name} ended at {formatClock(ended, zone)} {zoneName(zone)}.{gamer && ' Did it go ahead?'}</p>
      <div className={s.ended}>
        <Card lit as="section">
          <h2 className="sr">Your session</h2>
          <div className={s.with}><Avatar name={b.name} src={imageUrl(b.avatar)} size={48} />
            <div><b>{b.name}</b><small>{gamer ? `@${b.username}` : <><Flag code={b.country} /> {b.countryName}</>}</small></div>
          </div>
          <dl className={s.facts}>
            <div><dt>Game</dt><dd>{b.game}</dd></div>
            <div><dt>Time</dt><dd>{formatSession(b.startsAt, zone)}</dd></div>
          </dl>
          <div className={s.text}>
            {gamer
              ? <p>Confirm it and {b.name} is paid now. If something went wrong, report a problem instead and the payment stays held.{by && <> If you do nothing, {b.name} is paid automatically on <b>{by}</b>.</>}</p>
              : <p>You’re paid {formatExact(payout(b.price, b.rate).payout, currency)} when {b.name} confirms, or automatically after {inWords(LIMITS.autoRelease)}{by && <>, on <b>{by}</b></>}.</p>}
            <div className={s.buttons}>
              {gamer ? <><ButtonLink href={`${path}?step=confirm`}>Confirm session</ButtonLink><ButtonLink look="secondary" href={`${path}/report`}>Report a problem</ButtonLink><TextLink quiet href={path}>View session</TextLink></>
                : <><ButtonLink href={path}>View session</ButtonLink><ButtonLink look="secondary" href={`${path}/report`}>Report a problem</ButtonLink></>}
            </div>
          </div>
        </Card>
      </div>
    </Shell>
  );
}
