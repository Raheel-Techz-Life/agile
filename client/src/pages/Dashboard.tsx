import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, lotNo, rupees, when } from '../api';
import { Card, PageTitle, Spinner, StatusBadge, Tag } from '../components/ui';

function Pill({ tone, children }: { tone: 'good' | 'warn' | 'muted'; children: string }) {
  const c = tone === 'good' ? 'bg-emerald-100 text-emerald-800' : tone === 'warn' ? 'bg-lacquer text-white' : 'bg-slate-200 text-slate-600';
  return <Tag className={c}>{children}</Tag>;
}

function bidState(b: any): [string, 'good' | 'warn' | 'muted'] {
  if (b.won) return ['You won', 'good'];
  if (b.leading) return ['Leading', 'good'];
  if (b.auction.status === 'Active') return ['Outbid', 'warn'];
  return [b.auction.status === 'Cancelled' ? 'Cancelled' : 'Did not win', 'muted'];
}

export default function Dashboard() {
  const [s, setS] = useState<any>(null); const [act, setAct] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => {
    Promise.all([api('/stats'), api('/me/activity')]).then(([stats, activity]) => { setS(stats); setAct(activity); }).catch(e => setErr(e.message));
  }, []);
  if (err) return <p role="alert" className="text-rose-700">{err}</p>; if (!s || !act) return <Spinner />;
  const items = [['Lots in the house', s.totalAuctions], ['Open now', s.activeAuctions], ['Closed', s.endedAuctions], ['Bids accepted', s.totalAcceptedBids], ['Flagged for review', s.flaggedAuctions]];
  const winning = act.bidding.filter((b: any) => b.leading || b.won).length;
  return (<div className="space-y-10">
    <PageTitle eyebrow="Your paddle" title={<>{act.bidding.length ? <>Winning <em className="text-lacquer">{winning}</em> of {act.bidding.length}</> : 'Your paddle'}</>} />
    <section><dl className="grid grid-cols-2 divide-slate-300 border-y border-slate-300 sm:grid-cols-5 sm:divide-x">{items.map(([l, v]) =>
        <div key={l as string} className="px-4 py-4 first:pl-0"><dt className="eyebrow text-slate-500">{l}</dt><dd className="mt-1 font-display text-4xl font-light tabular-nums">{v}</dd></div>)}</dl>
      <p className="mt-3 text-xs text-slate-500">House-wide counts, updated each time you open this page. "Flagged" means the detector scored a lot Medium or High; it is not a finding of fraud.</p></section>

    <section className="grid gap-6 lg:grid-cols-2">
      <Card><h2 className="text-2xl">Lots I'm bidding on</h2>
        {act.bidding.length === 0 ? <p className="mt-2 text-sm text-slate-500">You haven't bid on anything yet. <Link className="text-brand-600 underline" to="/auctions">Browse the marketplace</Link>.</p> :
          <ul className="mt-3 divide-y divide-slate-100">{act.bidding.map((b: any) => { const [label, tone] = bidState(b); return (
            <li key={b.auction.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0"><span className="eyebrow text-slate-400">{lotNo(b.auction.id)}</span><Link to={`/auctions/${b.auction.id}`} className="block truncate font-display text-lg hover:text-lacquer">{b.auction.title}</Link>
                <p className="text-xs text-slate-500">Your top bid {rupees(b.myHighestPaise)} · current {rupees(b.auction.currentPricePaise)} · {b.myBidCount} bid{b.myBidCount === 1 ? '' : 's'}</p></div>
              <Pill tone={tone}>{label}</Pill></li>); })}</ul>}</Card>
      <Card><div className="flex items-center justify-between"><h2 className="text-2xl">My consignments</h2><Link to="/auctions/new" className="eyebrow text-lacquer hover:underline">Consign +</Link></div>
        {act.selling.length === 0 ? <p className="mt-2 text-sm text-slate-500">You haven't listed anything yet.</p> :
          <ul className="mt-3 divide-y divide-slate-100">{act.selling.map((a: any) => (
            <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0"><span className="eyebrow text-slate-400">{lotNo(a.id)}</span><Link to={`/auctions/${a.id}`} className="block truncate font-display text-lg hover:text-lacquer">{a.title}</Link>
                <p className="text-xs text-slate-500">{rupees(a.currentPricePaise)} · {a.bidCount} bid{a.bidCount === 1 ? '' : 's'} · {a.status === 'Active' ? `ends ${when(a.endTime)}` : a.winner ? `sold to ${a.winner.name}` : a.status === 'Ended' ? 'no winner' : 'cancelled'}</p></div>
              <StatusBadge status={a.status} /></li>))}</ul>}</Card>
    </section>
    {act.log && <section aria-labelledby="bidlog"><div className="flex items-baseline justify-between border-b border-ink pb-2"><h2 id="bidlog" className="text-2xl">My bid log</h2><span className="eyebrow text-slate-500">Every attempt, newest first</span></div>
      {act.log.length === 0 ? <p className="py-6 text-sm text-slate-500">Nothing logged yet. Place a bid and it will appear here.</p> :
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead><tr className="eyebrow text-slate-500">{['Time', 'Lot', 'Price before', 'Your bid', 'Result'].map(h => <th key={h} className="py-3 pr-4 font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-200">{act.log.map((r: any) => <tr key={r.id}><td className="whitespace-nowrap py-3 pr-4 font-mono text-xs text-slate-500">{new Date(r.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', second: '2-digit' })}</td>
            <td className="py-3 pr-4"><Link to={`/auctions/${r.lotId}`} className="font-display text-base hover:text-lacquer">{r.title}</Link><span className="eyebrow ml-2 text-slate-400">{lotNo(r.lotId)}</span></td>
            <td className="py-3 pr-4 font-mono tabular-nums text-slate-600">{rupees(r.pricePaise)}</td><td className="py-3 pr-4 font-mono font-medium tabular-nums">{rupees(r.amountPaise)}</td>
            <td className="py-3"><Pill tone={r.result === 'Accepted' ? 'good' : 'warn'}>{r.result}</Pill></td></tr>)}</tbody></table></div>}</section>}</div>);
}
