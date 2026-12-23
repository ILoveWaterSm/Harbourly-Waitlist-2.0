'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Call, View } from '@/lib/services/call.browser';
import type { Ticket } from '@/lib/services/calls';

export type Device = 'mic' | 'camera' | 'screen';
export type Trouble = 'blocked' | 'missing' | 'busy';
/** 'joining' the first time, 'back' after a drop, 'failed' when joining doesn't work but is still being tried. */
export type Link = 'joining' | 'on' | 'back' | 'failed' | 'elsewhere';

const troubleOf = (e: unknown): Trouble => {
  const name = e instanceof Error || e instanceof DOMException ? e.name : '';
  return name === 'NotAllowedError' || name === 'SecurityError' ? 'blocked' : name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'TypeError' ? 'missing' : 'busy';
};

/** Joins the call and stays in it: comes back after a drop with the microphone and camera as they were. */
export function useCall({ ticket, nudged, yields }: { ticket: () => Promise<Ticket>; nudged: () => void; yields: boolean }) {
  const [view, setView] = useState<View | null>(null), [link, setLink] = useState<Link>('joining'), [offline, setOffline] = useState(false);
  const [trouble, setTrouble] = useState<Partial<Record<Device, Trouble>>>({}), [busy, setBusy] = useState<Partial<Record<Device, boolean>>>({});
  const call = useRef<Call | null>(null), want = useRef({ mic: true, camera: false }), run = useRef(0), hear = useRef(nudged), again = useRef<() => void>(() => {});
  useEffect(() => { hear.current = nudged; });

  const turn = useCallback(async (device: Device, on: boolean) => {
    const c = call.current; if (!c) return;
    if (device !== 'screen') want.current[device] = on;
    setBusy((b) => ({ ...b, [device]: true }));
    try { await c[device](on); setTrouble((t) => ({ ...t, [device]: undefined })); } catch (e) {
      console.warn(`${device} not started`, e);
      // Closing the browser's own window to choose a screen isn't a problem, but a computer that forbids it is.
      const closed = device === 'screen' && troubleOf(e) === 'blocked' && !/system/i.test(String((e as Error).message));
      if (!closed && call.current === c) setTrouble((t) => ({ ...t, [device]: troubleOf(e) }));
      if (device === 'camera') want.current.camera = false;
    }
    setBusy((b) => ({ ...b, [device]: false }));
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, tries = 0, been = false;
    const start = async () => {
      const mine = ++run.current, stale = () => run.current !== mine;
      clearTimeout(timer); call.current?.leave(); call.current = null;
      setLink(been ? 'back' : 'joining');
      const retry = () => { if (stale()) return; run.current++; setView(null); setLink(been ? 'back' : 'failed'); timer = setTimeout(start, Math.min(8000, 1000 * 2 ** tries++)); };
      try {
        const t = await ticket(); if (stale()) return;
        const { joinCall } = await import('@/lib/services/call.browser');
        const c = await joinCall(t, {
          nudged: () => hear.current(),
          change(v) {
            if (stale()) return;
            if (v.link === 'elsewhere') { run.current++; call.current = null; setView(null); setLink('elsewhere'); return; }
            if (v.link === 'lost') { call.current = null; retry(); return; }
            setView(v); setLink(v.link === 'on' ? 'on' : 'back');
          },
        });
        if (stale()) { c.leave(); return; }
        call.current = c; been = true; tries = 0; setLink('on');
        if (want.current.mic) void turn('mic', true);
        if (want.current.camera) void turn('camera', true);
      } catch (e) { console.warn('Call not joined', e); retry(); }
    };
    again.current = () => { tries = 0; void start(); };
    void start();
    const net = () => setOffline(!navigator.onLine);
    addEventListener('online', net); addEventListener('offline', net);
    return () => { run.current++; clearTimeout(timer); call.current?.leave(); call.current = null; removeEventListener('online', net); removeEventListener('offline', net); };
  }, [ticket, turn]);

  // One shared screen at a time. If both start in the same moment, one side always gives way.
  const both = !!view?.me.screen && !!view.them.screen;
  useEffect(() => { if (both && yields) void turn('screen', false); }, [both, yields, turn]);

  return {
    view, trouble, busy, turn, link: offline && (link === 'on' || link === 'back') ? 'back' as const : link,
    again: () => again.current(), sound: () => call.current?.sound(), nudge: () => call.current?.nudge(),
    clear: (device: Device) => setTrouble((t) => ({ ...t, [device]: undefined })),
    leave: () => { run.current++; call.current?.leave(); call.current = null; },
  };
}
