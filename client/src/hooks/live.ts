import { useEffect, useRef, useState } from 'react';
import { apiMode } from '../api';

export type LiveStatus = 'connecting' | 'live' | 'offline';
const TYPES = ['hello', 'bid', 'ended', 'cancelled', 'updated', 'viewers'];

/**
 * Subscribes to a Server-Sent Events stream under /api/v1. `onOpen` runs on every (re)connect so the caller can
 * refetch and fill any gap while the stream was down. The browser reconnects by itself; status tells the UI.
 */
export function useEventStream(path: string | null, handlers: { onEvent: (e: any) => void; onOpen?: () => void }) {
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const h = useRef(handlers); h.current = handlers;
  useEffect(() => {
    if (!path) { setStatus('offline'); return; }
    setStatus('connecting');
    let gone = false, stop = () => {};
    const connect = async () => {
      if (await apiMode() === 'demo') {
        const { demoStream } = await import('../demo/engine'); if (gone) return;
        stop = demoStream(path, e => h.current.onEvent(e)); setStatus('live'); h.current.onOpen?.(); return;
      }
      if (gone) return;
      if (typeof EventSource === 'undefined') { setStatus('offline'); return; }
      const es = new EventSource(`/api/v1${path}`, { withCredentials: true });
      es.onopen = () => { setStatus('live'); h.current.onOpen?.(); };
      es.onerror = () => setStatus(es.readyState === EventSource.CLOSED ? 'offline' : 'connecting');
      const fn = (ev: MessageEvent) => { try { h.current.onEvent(JSON.parse(ev.data)); } catch { /* ignore malformed */ } };
      TYPES.forEach(t => es.addEventListener(t, fn as EventListener));
      stop = () => es.close();
    };
    connect();
    return () => { gone = true; stop(); };
  }, [path]);
  return status;
}

/** True once we know the site is running on its own, without the API. */
export function useDemo() {
  const [demo, setDemo] = useState(false);
  useEffect(() => { apiMode().then(m => setDemo(m === 'demo')); }, []);
  return demo;
}

/** Re-renders every `ms` and returns the current time (ms). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

/** Remembers ids for a short time so newly arrived rows can be highlighted. */
export function useFlash(ms = 1600) {
  const [ids, setIds] = useState<Set<string>>(new Set());
  const flash = (id: string) => {
    setIds(s => new Set(s).add(id));
    setTimeout(() => setIds(s => { const n = new Set(s); n.delete(id); return n; }), ms);
  };
  return [ids, flash] as const;
}
