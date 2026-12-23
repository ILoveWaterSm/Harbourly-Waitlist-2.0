'use client';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { TextButton } from '@/components/Button';
import { control } from '@/components/Field';
import { Icon } from '@/components/Icon';
import type { Live } from '@/lib/live';
import { Lines, Message } from './Lines';
import type { Waiting } from './useLive';
import s from './chat.module.css';

const MOST = 2000;
/** Text and links, saved as they're sent. Works whether or not the call does. */
export function Chat({ live, waiting, name, zone, say }: { live: Live; waiting: Waiting[]; name: string; zone: string; say: (body: string, key?: string) => void }) {
  const [text, setText] = useState(''), list = useRef<HTMLUListElement>(null), low = useRef(true), over = text.length - MOST;
  const count = live.said.length + live.comings.length + waiting.length;
  // Follows new messages, unless they've scrolled up to read.
  useEffect(() => { if (low.current && list.current) list.current.scrollTop = list.current.scrollHeight; }, [count]);
  const send = (e?: FormEvent) => {
    e?.preventDefault(); const body = text.trim();
    if (!body || over > 0) return;
    low.current = true; setText(''); say(body);
  };
  const key = (e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } };
  return (
    <section className={s.chat} aria-label="Chat">
      <div className={s.head}><h2>Chat</h2><p>Saved with this session. The Harbourly team can read it if a problem is reported.</p></div>
      <ul className={s.list} ref={list} role="log" aria-label="Messages" tabIndex={0} onScroll={(e) => { const l = e.currentTarget; low.current = l.scrollHeight - l.scrollTop - l.clientHeight < 60; }}>
        <Lines said={live.said} comings={live.comings} name={name} zone={zone} />
        {waiting.map((w) => <Message key={w.key} mine name={name} at={w.failed ? <span className={s.failed}>{w.failed === 'fast' ? 'Not sent: too many at once.' : 'Not sent.'} <TextButton onClick={() => say(w.body, w.key)}>Send again</TextButton></span> : 'Sending…'}>{w.body}</Message>)}
      </ul>
      <form className={s.composer} onSubmit={send}>
        {over > 0 && <p role="alert">{over} {over === 1 ? 'character' : 'characters'} too long</p>}
        <label className="sr" htmlFor="message">Message {name}</label>
        <textarea id="message" className={control} rows={1} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={key} placeholder={`Message ${name}`} autoComplete="off" enterKeyHint="send" aria-invalid={over > 0 || undefined} />
        <button type="submit" className={s.send} aria-label="Send" disabled={!text.trim() || over > 0}><Icon name="send" /></button>
      </form>
    </section>
  );
}
