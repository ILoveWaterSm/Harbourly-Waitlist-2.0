import s from './Status.module.css';

const LABELS = {
  pending_payment: ['Awaiting payment', 'act'], expired: ['Expired', 'over'], confirmed: ['Confirmed', 'good'], cancelled: ['Cancelled', 'over'],
  in_session: ['In session', 'good'], pending_confirmation: ['Pending confirmation', 'act'], completed: ['Completed', 'good'],
  disputed: ['Disputed', 'act'], refunded: ['Refunded', 'over'], split: ['Split 50/50', 'over'],
} as const;
export type BookingStatus = keyof typeof LABELS;

/** Green: on track. Amber: someone needs to act. Grey: over. */
export function Status({ status, note }: { status: BookingStatus; note?: string }) {
  const [label, tone] = LABELS[status];
  return <span className={s.status}><span className={s[tone]}>{label}</span>{note && <span className={s.act}>{note}</span>}</span>;
}
