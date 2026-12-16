import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api, ApiError, duration, rupees, when } from '../api';
import { useAuth } from '../auth';
import { Button, Card, ErrorNote, StatusBadge, Spinner, inputCls } from '../components/ui';

function useCountdown(end?: string) {
  const [left, setLeft] = useState(0);
  useEffect(() => { if (!end) return; const tick = () => setLeft(Math.max(0, new Date(end).getTime() - Date.now())); tick(); const t = setInterval(tick, 1000); return () => clearInterval(t); }, [end]);
  return { left, text: duration(left) };
}
export default function AuctionDetail() {
  const { id } = useParams(); const { user } = useAuth();
  const [data, setData] = useState<any>(null); const [err, setErr] = useState(''); const [amount, setAmount] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const key = useRef<string | null>(null);
  const load = useCallback(() => api(`/auctions/${id}`).then(setData).catch(e => setErr(e.message)), [id]);
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]); // polling; the server is the source of truth
  const cd = useCountdown(data?.auction.endTime);
  async function bid(e: FormEvent) {
    e.preventDefault(); setErr(''); setMsg(''); setBusy(true);
    key.current ??= crypto.randomUUID(); // reused if the request is retried after a network failure
    try { const r = await api(`/auctions/${id}/bids`, { method: 'POST', body: { amountPaise: Math.round(Number(amount) * 100) }, headers: { 'Idempotency-Key': key.current } }); key.current = null; setAmount(''); setMsg(r.extendedTo ? `Bid placed. Late bid: the auction now ends ${when(r.extendedTo)}.` : 'Bid placed.'); await load(); }
    catch (x) { if (x instanceof ApiError) { key.current = null; setErr(x.details?.join('; ') ?? x.message); await load(); } else setErr('Network problem. Check "Bid history" before retrying; a retry will not create a duplicate.'); }
    finally { setBusy(false); }
  }
  async function cancel() {
    if (!confirm('Cancel this auction? It will stop accepting bids. This cannot be undone.')) return;
    setErr(''); setMsg(''); setBusy(true);
    try { await api(`/auctions/${id}/cancel`, { method: 'POST' }); setMsg('Auction cancelled.'); await load(); }
    catch (x) { setErr(x instanceof Error ? x.message : 'Something went wrong.'); } finally { setBusy(false); }
  }
  if (err && !data) return <ErrorNote msg={err} />; if (!data) return <Spinner />;
  const a = data.auction; const isSeller = user?.id === a.seller.id; const open = a.status === 'Active' && cd.left > 0; const min = a.currentPricePaise + a.minIncrementPaise;
  return (<div className="grid gap-6 lg:grid-cols-3"><div className="space-y-4 lg:col-span-2">
    <Card><div className="flex items-start justify-between gap-3"><h1 className="text-2xl font-bold">{a.title}</h1><StatusBadge status={a.status} /></div>
      <p className="mt-1 text-sm text-slate-500">{a.category} · seller {a.seller.name}</p><p className="mt-4 whitespace-pre-wrap text-slate-700">{a.description || 'No description provided.'}</p></Card>
    <Card><h2 className="font-semibold">Bid history</h2>{data.bids.length === 0 ? <p className="mt-2 text-sm text-slate-500">No bids yet.</p> :
      <div className="mt-3 overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-slate-500"><th className="py-1">Bidder</th><th>Amount</th><th>Time (IST)</th></tr></thead>
        <tbody>{data.bids.map((b: any, i: number) => <tr key={b.id} className={`border-t border-slate-100 ${i === 0 ? 'font-semibold' : ''}`}><td className="py-1.5">{b.bidder}</td><td>{rupees(b.amountPaise)}</td><td>{when(b.at)}</td></tr>)}</tbody></table></div>}</Card></div>
    <div className="space-y-4"><Card><p className="text-xs uppercase tracking-wide text-slate-500">{a.bidCount ? 'Current highest bid' : 'Starting price'}</p><p className="text-3xl font-bold">{rupees(a.currentPricePaise)}</p>
      <p className="mt-1 text-sm text-slate-600">{a.status === 'Active' ? <>Ends in <span className="font-semibold tabular-nums">{cd.text}</span> <span className="text-slate-400">({when(a.endTime)})</span></> : a.status === 'Cancelled' ? 'Cancelled by the seller.' : `Ended ${when(a.endTime)}`}</p>
      {a.status === 'Active' && <p className="mt-1 text-xs text-slate-500">Bids in the last 2 minutes extend the deadline, so nobody can win by sniping.</p>}
      {data.outcome && <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">{data.outcome.winner ? <>Winner: <strong>{data.outcome.winner.name}</strong> at {rupees(data.outcome.finalPricePaise)}</> : data.outcome.message}</div>}
      {open && (user ? isSeller ? <div className="mt-4 space-y-3"><p className="text-sm text-slate-600">You can't bid on your own auction.</p>
          {a.bidCount === 0 && <Button variant="danger" onClick={cancel} disabled={busy} className="w-full">Cancel auction</Button>}<ErrorNote msg={err} />{msg && <p role="status" className="text-sm text-emerald-700">{msg}</p>}</div> :
        <form onSubmit={bid} className="mt-4 space-y-3"><label className="block text-sm font-medium">Your bid (₹)<input type="number" step="0.01" min={min / 100} className={`${inputCls} mt-1`} value={amount} onChange={e => setAmount(e.target.value)} placeholder={`Min ${rupees(min)}`} required /></label>
          <ErrorNote msg={err} />{msg && <p role="status" className="text-sm text-emerald-700">{msg}</p>}<Button type="submit" disabled={busy} className="w-full">{busy ? 'Placing…' : 'Place bid'}</Button></form>
        : <p className="mt-4 text-sm"><Link to="/login" className="text-brand-600 underline">Log in</Link> to bid.</p>)}
    </Card></div></div>);
}
