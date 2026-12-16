import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Clock, Eye, Trophy, TriangleAlert, Wifi, WifiOff, Zap } from 'lucide-react';
import { api, ApiError, duration, lotNo, rupees, when } from '../api';
import { useAuth } from '../auth';
import { Button, ErrorNote, StatusBadge } from '../components/ui';
import { useToast } from '../components/toast';
import { LiveStatus, useEventStream, useFlash, useNow } from '../hooks/live';

interface Bid { id: string; bidder: string; bidderId: string; amountPaise: number; at: string }
interface Auction {
  id: string; title: string; description: string; category: string; seller: { id: string; name?: string }; startingPricePaise: number;
  currentPricePaise: number; minIncrementPaise: number; bidCount: number; leadingBidderId: string | null; endTime: string; status: string;
  winner: { id: string; name: string } | null; finalPricePaise: number | null;
}
type Conflict = { kind: 'outbid' | 'low' | 'closed' | 'other'; text: string; minimumPaise?: number };
const later = (a: string, b: string) => (new Date(b) > new Date(a) ? b : a);

function LivePill({ status, viewers }: { status: LiveStatus; viewers: number }) {
  if (status === 'live') return <span className="eyebrow inline-flex items-center gap-2 text-emerald-300">
    <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" /></span>
    Live room <span className="text-paper/50"><Eye size={11} className="mb-px inline" aria-hidden /> {viewers} watching</span></span>;
  return <span className="eyebrow inline-flex items-center gap-1.5 text-amber-300">
    {status === 'connecting' ? <Wifi size={12} aria-hidden /> : <WifiOff size={12} aria-hidden />}{status === 'connecting' ? 'Connecting…' : 'Offline · refreshing every 5s'}</span>;
}

export default function AuctionDetail() {
  const { id } = useParams(); const { user } = useAuth(); const toast = useToast();
  const [a, setA] = useState<Auction | null>(null); const [bids, setBids] = useState<Bid[]>([]); const [outcome, setOutcome] = useState<any>(null);
  const [viewers, setViewers] = useState(0); const [loadErr, setLoadErr] = useState(''); const [priceTick, setPriceTick] = useState(0);
  const [fresh, flash] = useFlash();
  const offset = useRef(0); // server clock minus browser clock, so every viewer sees the same countdown
  const aRef = useRef(a); aRef.current = a; const userRef = useRef(user); userRef.current = user;
  const bidRef = useRef<(amountPaise: number) => void>(() => {});

  const load = useCallback(async () => {
    try {
      const d = await api(`/auctions/${id}`);
      offset.current = new Date(d.serverTime).getTime() - Date.now();
      setA(d.auction); setBids(d.bids); setOutcome(d.outcome); setViewers(d.viewers); setLoadErr('');
    } catch (e: any) { setLoadErr(e.message); }
  }, [id]);
  useEffect(() => { setA(null); load(); }, [load]);

  const status = useEventStream(id ? `/auctions/${id}/events` : null, {
    onOpen: load, // refetch on every (re)connect so nothing that happened while disconnected is missed
    onEvent: e => {
      const me = userRef.current?.id;
      if (e.type === 'hello') setViewers(e.viewers);
      else if (e.type === 'viewers') setViewers(e.count);
      else if (e.type === 'updated') setA(cur => cur && { ...cur, title: e.title, description: e.description });
      else if (e.type === 'cancelled') { load(); toast({ tone: 'warn', title: 'The seller cancelled this auction.' }); }
      else if (e.type === 'ended') {
        load();
        toast(e.winner?.id === me ? { tone: 'success', title: 'You won!', body: `Final price ${rupees(e.finalPricePaise)}.`, ms: 10000 }
          : { tone: 'info', title: 'Auction ended', body: e.winner ? `${e.winner.name} won at ${rupees(e.finalPricePaise)}.` : 'No bids were placed.' });
      } else if (e.type === 'bid') {
        const prev = aRef.current;
        setBids(bs => bs.some(b => b.id === e.bid.id) ? bs : [e.bid, ...bs].sort((x, y) => y.amountPaise - x.amountPaise));
        // Events can arrive slightly out of order under load; prices only ever go up, so never apply an older one.
        setA(cur => cur && e.currentPricePaise >= cur.currentPricePaise
          ? { ...cur, currentPricePaise: e.currentPricePaise, bidCount: Math.max(cur.bidCount, e.bidCount), leadingBidderId: e.leadingBidderId, endTime: later(cur.endTime, e.endTime) }
          : cur && { ...cur, endTime: later(cur.endTime, e.endTime) });
        flash(e.bid.id); setPriceTick(t => t + 1);
        if (me && e.bid.bidderId !== me && prev?.leadingBidderId === me)
          toast({ tone: 'warn', title: "You've been outbid", body: `${e.bid.bidder} bid ${rupees(e.bid.amountPaise)}.`, action: { label: `Bid ${rupees(e.minimumNextPaise)}`, onClick: () => bidRef.current(e.minimumNextPaise) } });
        if (e.extended) toast({ tone: 'info', title: 'Deadline extended', body: `A late bid moved the end to ${when(e.endTime)}.` });
      }
    }
  });
  // Fallback when the live stream is unavailable (blocked by a proxy, server busy, network drop).
  useEffect(() => { if (status === 'live') return; const t = setInterval(load, 5000); return () => clearInterval(t); }, [status, load]);

  const now = useNow(1000) + offset.current;
  const left = a ? new Date(a.endTime).getTime() - now : 0;
  const closingFired = useRef(false);
  useEffect(() => { // at zero, ask the server: it closes the auction and announces the result to everyone watching
    if (a?.status === 'Active' && left <= 0 && !closingFired.current) { closingFired.current = true; setTimeout(load, 600); }
    if (left > 0) closingFired.current = false;
  }, [a?.status, left, load]);

  if (loadErr && !a) return <ErrorNote msg={loadErr} />;
  if (!a) return <DetailSkeleton />;
  const isSeller = user?.id === a.seller.id; const open = a.status === 'Active' && left > 0;
  const myBids = user ? bids.filter(b => b.bidderId === user.id) : [];
  const leading = !!user && a.leadingBidderId === user.id;
  const urgent = open && left < 120_000;

  const shownPrice = a.status === 'Ended' && a.finalPricePaise ? a.finalPricePaise : a.currentPricePaise;
  return (<div className="grid gap-10 lg:grid-cols-[1fr_380px]">
    <div className="min-w-0">
      <Link to="/auctions" className="eyebrow text-slate-500 hover:text-ink">← Catalogue</Link>
      <div className="mt-6 flex flex-wrap items-center gap-3"><span className="eyebrow text-lacquer">{lotNo(a.id)}</span><span className="eyebrow text-slate-400">·</span><span className="eyebrow text-slate-500">{a.category}</span>{a.status !== 'Active' && <StatusBadge status={a.status} />}</div>
      <h1 className="mt-3 text-5xl font-light leading-[1.02] tracking-tight sm:text-6xl">{a.title}</h1>
      <p className="mt-4 text-slate-600">Consigned by <span className="font-medium text-ink">{a.seller.name}</span> · opening price {rupees(a.startingPricePaise)} · steps of {rupees(a.minIncrementPaise)}</p>
      <div className="mt-8 border-t border-slate-300 pt-6"><p className="eyebrow text-slate-500">Lot essay</p>
        <p className="mt-3 max-w-2xl whitespace-pre-wrap font-display text-xl font-light leading-9 text-slate-800">{a.description || 'The consignor has not written a description.'}</p></div>

      <section className="mt-12" aria-labelledby="ledger"><div className="flex items-baseline justify-between border-b border-ink pb-2"><h2 id="ledger" className="text-2xl">Bid ledger</h2><span className="eyebrow text-slate-500">{a.bidCount} bid{a.bidCount === 1 ? '' : 's'} · newest highest</span></div>
        {bids.length === 0 ? <p className="py-6 text-slate-500">No bids yet. The opening price stands at {rupees(a.startingPricePaise)}.</p> :
          <ol className="divide-y divide-dashed divide-slate-300">{bids.map((b, i) => <li key={b.id} className={`grid grid-cols-[2rem_1fr_auto] items-baseline gap-3 py-3 ${fresh.has(b.id) ? 'flash' : ''}`}>
            <span className="font-mono text-xs text-slate-400">{String(bids.length - i).padStart(2, '0')}</span>
            <span className="min-w-0 truncate">{i === 0 && <Trophy size={13} className="mr-1.5 inline text-brass" aria-label="Highest" />}<span className={i === 0 ? 'font-semibold' : 'text-slate-700'}>{b.bidder}</span>
              {b.bidderId === user?.id && <span className="eyebrow ml-2 text-lacquer">you</span>}<span className="ml-2 text-xs text-slate-400">{when(b.at)}</span></span>
            <span className={`font-mono tabular-nums ${i === 0 ? 'text-lg font-medium' : 'text-slate-600'}`}>{rupees(b.amountPaise)}</span></li>)}</ol>}
      </section>
    </div>

    <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
      <div className={`rounded-md bg-ink p-6 text-paper shadow-xl shadow-slate-900/15 ${urgent ? 'ring-2 ring-lacquer ring-offset-2 ring-offset-paper' : ''}`}>
        <div className="flex items-center justify-between gap-2">{a.status === 'Active' ? <LivePill status={status} viewers={viewers} /> : <span className="eyebrow text-paper/50">{a.status === 'Ended' ? 'Hammer down' : 'Withdrawn'}</span>}<span className="eyebrow text-paper/40">{lotNo(a.id)}</span></div>
        <p className="eyebrow mt-6 text-paper/50">{a.status === 'Ended' ? 'Hammer price' : a.bidCount ? 'Current bid' : 'Opening at'}</p>
        <p className="mt-1 font-display text-5xl font-light tabular-nums"><span key={priceTick} className={priceTick ? 'pop' : ''}>{rupees(shownPrice)}</span></p>

        {a.status === 'Active' ? <div className="mt-5 flex items-end justify-between border-t border-paper/15 pt-4">
            <div><p className="eyebrow text-paper/50">{urgent ? 'Final call' : 'Closes in'}</p><p className={`mt-1 flex items-center gap-2 font-mono text-2xl tabular-nums ${urgent ? 'text-[#ff8a70]' : ''}`}><Clock size={18} className={urgent ? 'animate-pulse' : 'text-paper/40'} aria-hidden />{left > 0 ? duration(left) : 'Closing…'}</p></div>
            <p className="text-right text-xs text-paper/50">{when(a.endTime)}</p></div>
          : <p className="mt-4 border-t border-paper/15 pt-4 text-sm text-paper/70">{a.status === 'Cancelled' ? 'The consignor withdrew this lot before any bids.' : `Closed ${when(a.endTime)}`}</p>}
        {a.status === 'Active' && <p className="mt-2 text-xs leading-5 text-paper/50">{urgent ? 'Every bid now adds time, so the room can answer.' : 'A bid in the final two minutes extends the close. No sniping.'}</p>}

        {outcome && <div className="mt-5 rounded border border-paper/15 p-3 text-sm">{outcome.winner ? <>{outcome.winner.id === user?.id ? <strong className="text-emerald-300">You won this lot </strong> : <>Sold to <strong>{outcome.winner.name}</strong> </>}for {rupees(outcome.finalPricePaise)}</> : outcome.message}</div>}

        {open && user && !isSeller && myBids.length > 0 && (leading
          ? <div className="mt-5 flex items-center gap-2 rounded bg-emerald-400/15 px-3 py-2 text-sm font-medium text-emerald-200"><Trophy size={15} aria-hidden />You hold the highest bid</div>
          : <div className="mt-5 flex items-center gap-2 rounded bg-amber-400/15 px-3 py-2 text-sm font-medium text-amber-200"><TriangleAlert size={15} aria-hidden />Outbid · your best was {rupees(Math.max(...myBids.map(b => b.amountPaise)))}</div>)}

        {open && (!user ? <Link to="/login" className="mt-6 block rounded-md bg-lacquer py-3 text-center font-medium text-white hover:bg-lacquer-dark">Log in to bid</Link>
          : isSeller ? <SellerPanel a={a} onDone={load} />
          : <BidForm a={a} leading={leading} onPlaced={load} bidRef={bidRef} />)}
      </div>
      <p className="px-1 text-xs leading-5 text-slate-500">Every bid is checked against the live price in one atomic step. If two people bid at the same moment, exactly one is accepted and the other is shown the new minimum straight away.</p>
    </aside></div>);
}

function BidForm({ a, leading, onPlaced, bidRef }: { a: Auction; leading: boolean; onPlaced: () => void; bidRef: React.MutableRefObject<(p: number) => void> }) {
  const toast = useToast();
  const [amount, setAmount] = useState(''); const [busy, setBusy] = useState(false); const [conflict, setConflict] = useState<Conflict | null>(null);
  const key = useRef<{ k: string; amount: number } | null>(null);
  const min = a.currentPricePaise + a.minIncrementPaise;
  const quick = [min, min + a.minIncrementPaise, min + 4 * a.minIncrementPaise];
  const typed = Math.round(Number(amount) * 100);
  const tooLow = amount !== '' && typed < min;

  async function place(amountPaise: number) {
    if (busy) return;
    // Guard against an extra zero: confirm bids far above the current price.
    if (amountPaise >= a.currentPricePaise * 2 && amountPaise - a.currentPricePaise >= 10 * a.minIncrementPaise
      && !confirm(`Bid ${rupees(amountPaise)}? That is ${(amountPaise / a.currentPricePaise).toFixed(1)}× the current price.`)) return;
    setBusy(true); setConflict(null);
    if (key.current?.amount !== amountPaise) key.current = { k: crypto.randomUUID(), amount: amountPaise }; // same key only for a retry of the same bid
    try {
      const r = await api(`/auctions/${a.id}/bids`, { method: 'POST', body: { amountPaise }, headers: { 'Idempotency-Key': key.current.k } });
      key.current = null; setAmount('');
      toast({ tone: 'success', title: r.replayed ? 'Bid already placed' : `Bid placed: ${rupees(amountPaise)}`, body: r.extendedTo ? `Late bid, so the auction now ends ${when(r.extendedTo)}.` : "You're the highest bidder." });
      onPlaced();
    } catch (x) {
      if (!(x instanceof ApiError)) { setConflict({ kind: 'other', text: 'Network problem. Check the bid history, then retry: a retry can never create a duplicate bid.' }); return; }
      key.current = null; const d = x.data ?? {};
      if (d.code === 'OUTBID') setConflict({ kind: 'outbid', text: `Someone else bid a moment before you. The price is now ${rupees(d.currentPricePaise)}.`, minimumPaise: d.minimumPaise });
      else if (d.code === 'BID_TOO_LOW') setConflict({ kind: 'low', text: `The minimum bid is now ${rupees(d.minimumPaise)}.`, minimumPaise: d.minimumPaise });
      else if (d.code === 'AUCTION_CLOSED') setConflict({ kind: 'closed', text: 'Bidding has just closed.' });
      else setConflict({ kind: 'other', text: x.details?.join('; ') ?? x.message });
      onPlaced(); // refresh to the true state either way
    } finally { setBusy(false); }
  }
  bidRef.current = place;
  function submit(e: FormEvent) { e.preventDefault(); if (!tooLow && typed > 0) place(typed); }

  return (<form onSubmit={submit} className="mt-6 space-y-3 border-t border-paper/15 pt-5">
    <p className="eyebrow text-paper/50">Raise your paddle</p>
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="Quick bids">{quick.map((q, i) =>
      <button type="button" key={q} onClick={() => { setAmount(String(q / 100)); setConflict(null); }} className={`rounded border px-1 py-2 text-center font-mono text-xs tabular-nums transition ${typed === q ? 'border-paper bg-paper text-ink' : 'border-paper/25 text-paper/85 hover:border-paper/60'}`}>
        <span className="block text-[9.5px] uppercase tracking-[0.12em] opacity-60">{i === 0 ? 'Minimum' : `+${i === 1 ? 1 : 4} step${i === 1 ? '' : 's'}`}</span>{rupees(q).replace('.00', '')}</button>)}</div>
    <label className="block"><span className="sr-only">Your bid in rupees</span>
      <div className={`flex items-center rounded border bg-paper/5 focus-within:border-paper ${tooLow ? 'border-[#ff8a70]' : 'border-paper/25'}`}><span className="pl-3 font-display text-xl text-paper/50">₹</span>
      <input type="number" step="0.01" min={min / 100} inputMode="decimal" className="w-full bg-transparent px-2 py-2.5 font-display text-xl tabular-nums text-paper placeholder:text-paper/30 focus:outline-none" value={amount}
        onChange={e => { setAmount(e.target.value); setConflict(null); }} placeholder={`${(min / 100).toLocaleString('en-IN')} or more`} required aria-invalid={tooLow} /></div></label>
    {tooLow && <p className="text-xs text-[#ff8a70]">The minimum is {rupees(min)}: the current bid plus one {rupees(a.minIncrementPaise)} step.</p>}
    {conflict && <div role="alert" className={`rounded px-3 py-2.5 text-sm ${conflict.kind === 'outbid' || conflict.kind === 'low' ? 'bg-amber-300 text-ink' : 'bg-rose-200 text-rose-950'}`}>
      <p className="font-medium">{conflict.kind === 'outbid' ? 'Beaten to it' : conflict.kind === 'low' ? 'Bid too low' : conflict.kind === 'closed' ? 'Too late' : 'Bid not placed'}</p><p>{conflict.text}</p>
      {conflict.minimumPaise && <button type="button" disabled={busy} onClick={() => place(conflict.minimumPaise!)} className="mt-2 inline-flex items-center gap-1 rounded bg-ink px-3 py-1.5 text-xs font-semibold text-paper hover:bg-slate-800 disabled:opacity-50"><Zap size={13} aria-hidden />Bid {rupees(conflict.minimumPaise)} now</button>}</div>}
    <Button type="submit" variant="accent" disabled={busy || tooLow} className="w-full py-3 text-base">{busy ? 'Placing…' : leading ? 'Raise my bid' : typed >= min ? `Bid ${rupees(typed)}` : 'Place bid'}</Button>
  </form>);
}

function SellerPanel({ a, onDone }: { a: Auction; onDone: () => void }) {
  const toast = useToast(); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function cancel() {
    if (!confirm('Withdraw this lot? It will stop accepting bids. This cannot be undone.')) return;
    setBusy(true); setErr('');
    try { await api(`/auctions/${a.id}/cancel`, { method: 'POST' }); toast({ tone: 'info', title: 'Lot withdrawn' }); onDone(); }
    catch (x) { setErr(x instanceof Error ? x.message : 'Something went wrong.'); onDone(); } finally { setBusy(false); }
  }
  return (<div className="mt-6 space-y-3 border-t border-paper/15 pt-5"><p className="text-sm text-paper/70">This is your lot, so you can't bid on it. Watching live with everyone else.</p>
    {a.bidCount === 0 ? <button onClick={cancel} disabled={busy} className="w-full rounded-md border border-[#ff8a70]/60 py-2.5 text-sm font-medium text-[#ff8a70] hover:bg-[#ff8a70]/10 disabled:opacity-50">Withdraw this lot</button>
      : <p className="text-xs text-paper/50">It has bids, so it can no longer be withdrawn.</p>}<ErrorNote msg={err} /></div>);
}

function DetailSkeleton() {
  return (<div className="grid gap-10 lg:grid-cols-[1fr_380px]" aria-busy="true" aria-label="Loading lot">
    <div><div className="skeleton h-3 w-24" /><div className="skeleton mt-6 h-12 w-3/4" /><div className="skeleton mt-4 h-4 w-1/2" /><div className="skeleton mt-10 h-24 w-full" /></div>
    <div className="rounded-md bg-ink p-6"><div className="h-3 w-24 rounded bg-paper/10" /><div className="mt-6 h-12 w-48 rounded bg-paper/10" /><div className="mt-8 h-11 w-full rounded bg-paper/10" /></div></div>);
}
