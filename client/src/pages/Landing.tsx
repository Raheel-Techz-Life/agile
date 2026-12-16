import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { api, duration, lotNo, rupees } from '../api';
import { useEventStream, useFlash, useNow } from '../hooks/live';

/** Live data for the whole page: every open lot, kept current by the marketplace event stream. */
function useOpenLots() {
  const [lots, setLots] = useState<any[] | null>(null);
  const load = useCallback(() => { api('/auctions?status=Active').then(r => setLots(r.auctions)).catch(() => setLots([])); }, []);
  useEffect(load, [load]);
  const [fresh, flash] = useFlash();
  useEventStream('/events', {
    onOpen: load,
    onEvent: e => {
      if (e.type === 'bid') { setLots(l => l && l.map(a => a.id === e.auctionId && e.currentPricePaise >= a.currentPricePaise ? { ...a, currentPricePaise: e.currentPricePaise, bidCount: e.bidCount, endTime: e.endTime } : a)); flash(e.auctionId); }
      if (e.type === 'ended' || e.type === 'cancelled') setLots(l => l && l.filter(a => a.id !== e.auctionId));
    }
  });
  return { lots, fresh };
}

export default function Landing() {
  const { lots, fresh } = useOpenLots(); const now = useNow(1000);
  const featured = useMemo(() => lots?.filter(a => new Date(a.endTime).getTime() > now).sort((a, b) => new Date(a.endTime).getTime() - new Date(b.endTime).getTime())[0], [lots, now]);

  return <div className="-mt-10 space-y-20 pb-6">
    {/* ticker */}
    {lots && lots.length > 0 && <div className="relative mx-[calc(50%-50vw)] overflow-hidden border-b border-slate-300 bg-ink py-2.5 text-paper" aria-label="Open lots">
      <div className="ticker flex w-max gap-10 whitespace-nowrap">{[...lots, ...lots].map((a, i) =>
        <Link key={`${a.id}-${i}`} to={`/auctions/${a.id}`} className={`eyebrow inline-flex items-center gap-3 rounded px-1 ${fresh.has(a.id) ? 'text-amber-300' : 'text-paper/80 hover:text-white'}`} aria-hidden={i >= lots.length}>
          <span className="text-paper/40">{lotNo(a.id)}</span><span className="normal-case tracking-normal">{a.title}</span><span className="text-white">{rupees(a.currentPricePaise)}</span>
          <span className="text-paper/40">· {duration(new Date(a.endTime).getTime() - now)}</span></Link>)}</div></div>}

    {/* hero */}
    <section className="!mt-14 grid items-end gap-12 lg:grid-cols-[1.15fr_.85fr]">
      <div>
        <p className="eyebrow text-lacquer">The online auction house with nothing to hide</p>
        <h1 className="mt-5 text-6xl font-light leading-[0.95] tracking-tight sm:text-7xl lg:text-8xl">Every bid,<br /><em className="font-normal text-lacquer">accounted&nbsp;for.</em></h1>
        <p className="mt-8 max-w-xl text-lg leading-8 text-slate-600">Bid alongside everyone else in real time. The server checks every offer against the live price, late bids buy the room extra time, and unusual patterns go to a person, not an algorithm, for review.</p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Link to="/auctions" className="inline-flex items-center gap-2 rounded-md bg-ink px-5 py-3 font-medium text-paper transition hover:bg-slate-800">Browse the catalogue <ArrowRight size={17} /></Link>
          <Link to="/register" className="rounded-md border border-slate-400 px-5 py-3 font-medium text-ink transition hover:border-ink">Consign an item</Link>
        </div>
      </div>

      {/* now on the block: the real lot closing soonest, live */}
      <div className="relative">
        <div className="absolute -left-3 -top-3 h-full w-full rounded-md border border-slate-300" aria-hidden />
        {featured ? <Link to={`/auctions/${featured.id}`} className="group relative block rounded-md bg-ink p-6 text-paper shadow-xl shadow-slate-900/10">
          <div className="flex items-center justify-between"><span className="eyebrow inline-flex items-center gap-2 text-emerald-300"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />On the block now</span><span className="eyebrow text-paper/40">{lotNo(featured.id)}</span></div>
          <p className="mt-6 font-display text-3xl leading-tight">{featured.title}</p>
          <p className="eyebrow mt-2 text-paper/50">{featured.category} · consigned by {featured.seller.name}</p>
          <div className="mt-8 flex items-end justify-between gap-4 border-t border-paper/15 pt-5">
            <div><p className="eyebrow text-paper/50">{featured.bidCount ? 'Current bid' : 'Opening at'}</p><p className={`mt-1 font-display text-4xl tabular-nums ${fresh.has(featured.id) ? 'pop' : ''}`} key={featured.currentPricePaise}>{rupees(featured.currentPricePaise)}</p></div>
            <div className="text-right"><p className="eyebrow text-paper/50">Closes in</p><p className="mt-1 font-mono text-xl tabular-nums">{duration(new Date(featured.endTime).getTime() - now)}</p></div>
          </div>
          <p className="mt-6 inline-flex items-center gap-1 text-sm text-paper/70 group-hover:text-white">{featured.bidCount} bid{featured.bidCount === 1 ? '' : 's'} so far · Join the room <ArrowUpRight size={15} /></p>
        </Link>
        : <div className="relative rounded-md bg-ink p-6 text-paper"><p className="eyebrow text-paper/50">On the block</p><p className="mt-6 font-display text-3xl">{lots ? 'Nothing open right now.' : 'Opening the room…'}</p>
            {lots && <Link to="/register" className="mt-6 inline-block text-sm text-paper/70 underline">Be the first to consign</Link>}</div>}
      </div>
    </section>

    {/* house rules */}
    <section className="border-t border-slate-300 pt-10">
      <div className="grid gap-10 sm:grid-cols-3">
        {[['I', 'One price, one winner', 'Each bid is checked against the live price in a single atomic step. When two people bid at the same moment, exactly one is accepted and the other sees the new minimum instantly.'],
          ['II', 'No sniping', 'A bid in the last two minutes extends the close, so the room always gets a fair chance to answer. Everyone watching sees it happen live.'],
          ['III', 'People make the call', 'Three plain signals (concentration, repetition, escalation) can flag a lot for review. A flag is a question for a human, never an automatic ban.']].map(([n, t, d]) =>
          <div key={n}><p className="font-display text-5xl font-light italic text-lacquer">{n}</p><h2 className="mt-4 text-2xl">{t}</h2><p className="mt-3 leading-7 text-slate-600">{d}</p></div>)}
      </div>
    </section>
  </div>;
}
