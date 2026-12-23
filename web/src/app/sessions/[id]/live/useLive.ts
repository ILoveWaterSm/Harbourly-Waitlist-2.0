'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Ending, Live, Said } from '@/lib/live';
import type { Ticket } from '@/lib/services/calls';

/** A message still on its way, or that didn't get there. */
export type Waiting = { key: string; body: string; at: number; failed?: 'fast' | 'lost' };
class Refused extends Error { constructor(readonly status: number) { super(`The server answered ${status}`); } }

async function ask<T>(url: string, body?: object): Promise<T> {
  const res = await fetch(url, { ...(body && { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }), signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Refused(res.status);
  return res.json() as Promise<T>;
}
const merge = (old: Said[], more: Said[]) => { const have = new Set(old.map((m) => m.id)), fresh = more.filter((m) => !have.has(m.id)); return fresh.length ? [...old, ...fresh].sort((a, b) => a.id - b.id) : old; };

/**
 * How the session stands on the server: chat, who came and went, a wish to end. Asks every few seconds, less often while the call can nudge it.
 * `over` is called once the session isn't on any more, or the person can't see it any more.
 */
export function useLive(id: string, first: Live, over: () => void) {
  const url = `/api/sessions/${id}`, [live, setLive] = useState(first), [waiting, setWaiting] = useState<Waiting[]>([]);
  const last = useRef(first.said.at(-1)?.id ?? 0), skew = useRef(0), newest = useRef(0), sent = useRef(0), ended = useRef(over), tell = useRef(() => {});
  useEffect(() => { ended.current = over; });
  // The server's clock, so a wrong clock on this device doesn't matter.
  const [base] = useState(() => ({ at: first.now }));
  const now = useCallback(() => (skew.current ? skew.current + performance.now() : base.at), [base]);

  const take = useCallback((l: Live, order: number) => {
    last.current = Math.max(last.current, l.said.at(-1)?.id ?? 0);
    setWaiting((w) => { const there = new Set(l.said.map((m) => m.key)), left = w.filter((x) => !there.has(x.key)); return left.length === w.length ? w : left; });
    const current = order >= newest.current;               // answers can overtake each other: only the newest says how it stands
    if (current) { newest.current = order; skew.current = l.now - performance.now(); }
    setLive((old) => ({ ...(current ? l : old), said: merge(old.said, l.said) }));
    if (current && l.status !== 'confirmed' && l.status !== 'in_session') ended.current();
  }, []);
  const refused = (e: unknown) => { if (e instanceof Refused && [401, 404, 409].includes(e.status)) ended.current(); };
  const look = useCallback(async () => {
    const order = ++sent.current;
    try { take(await ask<Live>(`${url}?after=${last.current}`), order); } catch (e) { refused(e); }
  }, [url, take]);
  const post = useCallback(async (body: object) => {
    const order = ++sent.current; take(await ask<Live>(url, { ...body, after: last.current }), order); tell.current();
  }, [url, take]);

  const say = useCallback(async (body: string, key: string = crypto.randomUUID()) => {
    setWaiting((w) => [...w.filter((x) => x.key !== key), { key, body, at: now() }]);
    try { await post({ do: 'say', body, key }); } catch (e) {
      setWaiting((w) => w.map((x) => (x.key === key ? { ...x, failed: e instanceof Refused && e.status === 429 ? 'fast' : 'lost' } : x)));
      refused(e);
    }
  }, [post, now]);
  /** False if it didn't get through. */
  const end = useCallback(async (what: Ending) => { try { await post({ do: what }); return true; } catch (e) { refused(e); return false; } }, [post]);
  const ticket = useCallback(() => ask<Ticket>(url, { do: 'join' }).catch((e) => { refused(e); throw e; }), [url]);

  return { live, waiting, now, look, say, end, ticket, tell };
}
