import type { Answers } from '@/lib/application';
import s from './coach.module.css';

/** An application as it will be, or was, sent. */
export function Sent({ a }: { a: Answers }) {
  return (
    <dl className={s.sent}>
      {a.games.map((g) => <div key={g.id}><dt>{g.name}</dt><dd>{g.rank}<small>{g.proofs.length === 1 ? '1 screenshot' : `${g.proofs.length} screenshots`}</small></dd></div>)}
      <div><dt>Marketplace profile</dt><dd>{a.link || <span className={s.none}>None</span>}</dd></div>
      <div><dt>What made you start coaching</dt><dd className={s.long}>{a.story}</dd></div>
    </dl>
  );
}
