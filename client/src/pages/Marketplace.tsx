import { useEffect, useState } from 'react';
const useDebounced = <T,>(v: T, ms = 300) => { const [d, setD] = useState(v); useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]); return d; };
import { Link } from 'react-router-dom';
import { api, rupees, when, CATEGORIES } from '../api';
import { Card, StatusBadge, Spinner, inputCls } from '../components/ui';
export default function Marketplace() {
  const [list, setList] = useState<any[] | null>(null); const [q, setQ] = useState({ search: '', category: '', status: 'Active' }); const [err, setErr] = useState('');
  const query = useDebounced(q);
  useEffect(() => { // debounced so typing doesn't fire a request per keystroke; stale responses are ignored
    let live = true; const p = new URLSearchParams(Object.entries(query).filter(([, v]) => v)); setList(null); setErr('');
    api(`/auctions?${p}`).then(r => { if (live) setList(r.auctions); }).catch(e => { if (live) setErr(e.message); });
    return () => { live = false; };
  }, [query]);
  return (<div className="space-y-5"><h1 className="text-2xl font-bold">Marketplace</h1>
    <div className="grid gap-3 sm:grid-cols-3"><input aria-label="Search" placeholder="Search title…" className={inputCls} value={q.search} onChange={e => setQ({ ...q, search: e.target.value })} />
      <select aria-label="Category" className={inputCls} value={q.category} onChange={e => setQ({ ...q, category: e.target.value })}><option value="">All categories</option>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>
      <select aria-label="Status" className={inputCls} value={q.status} onChange={e => setQ({ ...q, status: e.target.value })}><option value="">Any status</option><option>Active</option><option>Ended</option><option>Cancelled</option></select></div>
    {err && <p role="alert" className="text-rose-700">{err}</p>}{!list && !err && <Spinner />}
    {list?.length === 0 && <Card><p className="text-slate-600">No auctions match. Try changing the filters, or <Link className="text-brand-600 underline" to="/auctions/new">list an item</Link>.</p></Card>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list?.map(a => <Link key={a.id} to={`/auctions/${a.id}`}><Card className="h-full transition hover:border-brand-600">
      <div className="flex items-start justify-between gap-2"><h2 className="font-semibold">{a.title}</h2><StatusBadge status={a.status} /></div><p className="mt-1 text-xs text-slate-500">{a.category} · by {a.seller.name}</p>
      <p className="mt-4 text-2xl font-bold">{rupees(a.currentPricePaise)}</p><p className="text-xs text-slate-500">{a.bidCount} bid{a.bidCount === 1 ? '' : 's'} · ends {when(a.endTime)}</p></Card></Link>)}</div></div>);
}
