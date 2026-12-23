import { Button } from '@/components/Button';
import s from '../coach.module.css';

/** The end of each form. While setting up it leads to the next step; for a live coach it saves, and says so until something changes. */
export function Save({ busy, saved, live, label = live ? 'Save changes' : 'Save and continue', disabled }: { busy: boolean; saved?: boolean; live?: boolean; label?: string; disabled?: boolean }) {
  return <div className={s.buttons}><Button type="submit" busy={busy} disabled={disabled}>{busy ? 'Saving…' : label}</Button>{live && <p role="status" className={s.saved}>{saved && 'Saved'}</p>}</div>;
}
