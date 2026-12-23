import type { ReactNode } from 'react';
import type { Coming, Said } from '@/lib/live';
import { formatClock } from '@/lib/time';
import s from './chat.module.css';

/** Web addresses become links; everything else stays exactly as typed. */
function linked(body: string): ReactNode[] {
  return body.split(/(https?:\/\/[^\s<>"']+)/g).map((part, i) => {
    if (i % 2 === 0) return part;
    const tail = /[.,!?;:)\]]+$/.exec(part)?.[0] ?? '', href = part.slice(0, part.length - tail.length);
    return [<a key={i} href={href} target="_blank" rel="noopener noreferrer nofollow">{href}</a>, tail];
  });
}
const COMING = { joined: 'joined', left: 'left', dropped: 'lost connection' };

/** The chat, oldest first, with comings and goings between the messages. */
export function Lines({ said, comings = [], name, zone }: { said: Pick<Said, 'key' | 'mine' | 'body' | 'at'>[]; comings?: Coming[]; name: string; zone: string }) {
  const lines = [
    ...comings.map((c) => ({ at: c.at, key: `${c.mine}${c.what}${c.at}`, node: <li className={s.event}>{c.mine ? 'You' : name} {COMING[c.what]}, {formatClock(new Date(c.at), zone)}</li> })),
    ...said.map((m) => ({ at: m.at, key: m.key, node: <Message mine={m.mine} name={name} at={formatClock(new Date(m.at), zone)}>{m.body}</Message> })),
  ].sort((a, b) => a.at - b.at);
  return <>{lines.map((l) => <Keyed key={l.key}>{l.node}</Keyed>)}</>;
}
const Keyed = ({ children }: { children: ReactNode }) => children;
export function Message({ mine, name, at, children }: { mine: boolean; name: string; at: ReactNode; children: string }) {
  return <li className={mine ? `${s.message} ${s.mine}` : s.message}><p className={s.by}><b>{mine ? 'You' : name}</b><span>{at}</span></p><p className={s.body}>{linked(children)}</p></li>;
}
