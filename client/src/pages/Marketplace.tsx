import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { api, duration, lotNo, rupees, CATEGORIES } from '../api';
import { Card, PageTitle, StatusBadge, Tag, inputCls } from '../components/ui';
import { useEventStream, useFlash, useNow } from '../hooks/live';

const useDebounced = <T,>(v: T, ms = 300) => { const [d, setD] = useState(v); useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]); return d; };
const SORTS = { newest: 'Newest', ending: 'Ending soonest', priceAsc: 'Price: low to high', priceDesc: 'Price: high to low', bids: 'Most bids' } as const;
type Sort = keyof typeof SORTS;

export default function Marketplace() {
  const [list, setList] = useState<any[] | null>(null); const [err, setErr] = useState('');
  const [q, setQ] = useState({ search: '', category: '', status: 'Active' }); const [sort, setSort] = useState<Sort>('ending');
  const [fresh, flash] = useFlash(); const now = useNow(1000);
  const query = useDebounced(q);

  const load = useCallback(() => { // stale responses are ignored, so fast typing can't show an older result
    let live = true; const p = new URLSearchParams(Object.entries(query).filter(([, v]) => v));
    api(`/auctions?${p}`).then(r => { if (live) { setList(r.auctions); setErr(''); } }).catch(e => { if (live) setErr(e.message); });
    return () => { live = false; };
  }, [query]);
  useEffect(() => { setList(null); return load(); }, [load]);

  // Live prices: every card updates the moment anyone bids, without reloading the page.
  const status = useEventStream('/events', {
    onOpen: () => { load(); },
    onEvent: e => {
      if (e.type === 'bid') {
        setList(l => l && l.map(a => a.id === e.auctionId && e.currentPricePaise >= a.currentPricePaise
          ? { ...a, currentPricePaise: e.currentPricePaise, bidCount: Math.max(a.bidCount, e.bidCount), endTime: e.endTime } : a));
        flash(e.auctionId);
      } else if (e.type === 'ended' || e.type === 'cancelled') {
        setList(l => l && l.map(a => a.id === e.auctionId ? { ...a, status: e.type === 'ended' ? 'Ended' : 'Cancelled' } : a));
      }
    }
  });

  const sorted = useMemo(() => {
    if (!list) return null; const xs = [...list]; const t = (a: any) => new Date(a.endTime).getTime();
    if (sort === 'ending') xs.sort((a, b) => (a.status === 'Active' ? 0 : 1) - (b.status === 'Active' ? 0 : 1) || t(a) - t(b));
    if (sort === 'priceAsc') xs.sort((a, b) => a.currentPricePaise - b.currentPricePaise);
    if (sort === 'priceDesc') xs.sort((a, b) => b.currentPricePaise - a.currentPricePaise);
    if (sort === 'bids') xs.sort((a, b) => b.bidCount - a.bidCount);
    return xs; // 'newest' is the server's order
  }, [list, sort]);

  return (<div className="space-y-6">
    <PageTitle eyebrow={sorted ? `${sorted.length} lot${sorted.length === 1 ? '' : 's'}${status === 'live' ? ' · prices update live' : ''}` : 'Opening the catalogue…'} title={<>The <em className="text-lacquer">catalogue</em></>}>
      <Link to="/auctions/new" className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-slate-800">Consign an item</Link></PageTitle>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
      <label className="relative sm:col-span-2 lg:col-span-1"><span className="sr-only">Search</span><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
        <input placeholder="Search the catalogue…" className={`${inputCls} pl-9`} value={q.search} onChange={e => setQ({ ...q, search: e.target.value })} /></label>
      <select aria-label="Category" className={inputCls} value={q.category} onChange={e => setQ({ ...q, category: e.target.value })}><option value="">All departments</option>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>
      <select aria-label="Status" className={inputCls} value={q.status} onChange={e => setQ({ ...q, status: e.target.value })}><option value="">Open and closed</option><option value="Active">Open for bidding</option><option value="Ended">Closed</option><option value="Cancelled">Withdrawn</option></select>
      <select aria-label="Sort" className={inputCls} value={sort} onChange={e => setSort(e.target.value as Sort)}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
    </div>
    {err && <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{err}</p>}
    {!sorted && !err && <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">{[0, 1, 2, 3, 4, 5].map(i => <Card key={i}><div className="skeleton h-3 w-20" /><div className="skeleton mt-4 h-6 w-3/4" /><div className="skeleton mt-2 h-3 w-1/2" /><div className="skeleton mt-8 h-8 w-1/3" /></Card>)}</div>}
    {sorted?.length === 0 && <Card className="py-10 text-center"><p className="font-display text-2xl">Nothing on the block.</p><p className="mt-2 text-slate-600">Try other filters, or <Link className="text-lacquer underline" to="/auctions/new">consign an item</Link>.</p></Card>}
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{sorted?.map(a => {
      const left = new Date(a.endTime).getTime() - now; const active = a.status === 'Active' && left > 0; const soon = active && left < 3600_000;
      return (<Link key={a.id} to={`/auctions/${a.id}`} className="group rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-lacquer">
        <article className={`flex h-full flex-col rounded-md border border-slate-200 bg-card p-5 transition group-hover:-translate-y-0.5 group-hover:border-ink group-hover:shadow-[4px_4px_0_var(--color-ink)] ${fresh.has(a.id) ? 'flash' : ''}`}>
          <div className="flex items-center justify-between gap-2"><span className="eyebrow text-slate-400">{lotNo(a.id)}</span>
            {a.status !== 'Active' ? <StatusBadge status={a.status} /> : soon ? <Tag className="bg-lacquer text-white">Closing soon</Tag> : <span className="eyebrow text-slate-500">{a.category}</span>}</div>
          <h2 className="mt-3 text-2xl leading-tight group-hover:text-lacquer">{a.title}</h2>
          <p className="mt-1 text-sm text-slate-500">Consigned by {a.seller.name}</p>
          <div className="rule-dotted mt-auto h-3 pt-6 text-slate-300" aria-hidden />
          <div className="mt-3 flex items-end justify-between gap-3">
            <div><p className="eyebrow text-slate-500">{a.status === 'Ended' ? 'Hammer price' : a.bidCount ? 'Current bid' : 'Opening at'}</p>
              <p className="font-display text-3xl tabular-nums">{rupees(a.status === 'Ended' && a.finalPricePaise ? a.finalPricePaise : a.currentPricePaise)}</p></div>
            <div className="text-right"><p className="eyebrow text-slate-500">{a.bidCount} bid{a.bidCount === 1 ? '' : 's'}</p>
              {active ? <p className={`font-mono text-sm tabular-nums ${soon ? 'font-medium text-lacquer' : 'text-slate-700'}`}>{duration(left)}</p>
                : <p className="text-sm text-slate-600">{a.status === 'Active' ? 'Closing…' : a.status === 'Ended' ? (a.winner ? `Sold to ${a.winner.name}` : 'Unsold') : 'Withdrawn'}</p>}</div>
          </div>
        </article></Link>);
    })}</div></div>);
}
