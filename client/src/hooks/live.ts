import { useEffect, useRef, useState } from 'react';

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
    if (!path || typeof EventSource === 'undefined') { setStatus('offline'); return; }
    setStatus('connecting');
    const es = new EventSource(`/api/v1${path}`, { withCredentials: true });
    es.onopen = () => { setStatus('live'); h.current.onOpen?.(); };
    es.onerror = () => setStatus(es.readyState === EventSource.CLOSED ? 'offline' : 'connecting');
    const fn = (ev: MessageEvent) => { try { h.current.onEvent(JSON.parse(ev.data)); } catch { /* ignore malformed */ } };
    TYPES.forEach(t => es.addEventListener(t, fn as EventListener));
    return () => es.close();
  }, [path]);
  return status;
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
