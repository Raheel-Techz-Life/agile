import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, rupees, when } from '../api';
import { Card, Spinner, StatusBadge } from '../components/ui';

function Pill({ tone, children }: { tone: 'good' | 'warn' | 'muted'; children: string }) {
  const c = tone === 'good' ? 'bg-emerald-100 text-emerald-800' : tone === 'warn' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600';
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${c}`}>{children}</span>;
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
  const items = [['Total auctions', s.totalAuctions], ['Active auctions', s.activeAuctions], ['Ended auctions', s.endedAuctions], ['Accepted bids', s.totalAcceptedBids], ['Flagged auctions (Medium/High)', s.flaggedAuctions]];
  return (<div className="space-y-8">
    <section className="space-y-4"><h1 className="text-2xl font-bold">Dashboard</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">{items.map(([l, v]) => <Card key={l as string}><p className="text-xs text-slate-500">{l}</p><p className="mt-1 text-3xl font-bold">{v}</p></Card>)}</div>
      <p className="text-xs text-slate-500">Live counts from the database. "Flagged" means the detector scored the auction Medium or High; it is not a finding of fraud.</p></section>

    <section className="grid gap-6 lg:grid-cols-2">
      <Card><h2 className="font-semibold">My bids</h2>
        {act.bidding.length === 0 ? <p className="mt-2 text-sm text-slate-500">You haven't bid on anything yet. <Link className="text-brand-600 underline" to="/auctions">Browse the marketplace</Link>.</p> :
          <ul className="mt-3 divide-y divide-slate-100">{act.bidding.map((b: any) => { const [label, tone] = bidState(b); return (
            <li key={b.auction.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0"><Link to={`/auctions/${b.auction.id}`} className="block truncate font-medium text-brand-700 hover:underline">{b.auction.title}</Link>
                <p className="text-xs text-slate-500">Your top bid {rupees(b.myHighestPaise)} · current {rupees(b.auction.currentPricePaise)} · {b.myBidCount} bid{b.myBidCount === 1 ? '' : 's'}</p></div>
              <Pill tone={tone}>{label}</Pill></li>); })}</ul>}</Card>
      <Card><div className="flex items-center justify-between"><h2 className="font-semibold">My listings</h2><Link to="/auctions/new" className="text-sm text-brand-600 underline">List an item</Link></div>
        {act.selling.length === 0 ? <p className="mt-2 text-sm text-slate-500">You haven't listed anything yet.</p> :
          <ul className="mt-3 divide-y divide-slate-100">{act.selling.map((a: any) => (
            <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0"><Link to={`/auctions/${a.id}`} className="block truncate font-medium text-brand-700 hover:underline">{a.title}</Link>
                <p className="text-xs text-slate-500">{rupees(a.currentPricePaise)} · {a.bidCount} bid{a.bidCount === 1 ? '' : 's'} · {a.status === 'Active' ? `ends ${when(a.endTime)}` : a.winner ? `sold to ${a.winner.name}` : a.status === 'Ended' ? 'no winner' : 'cancelled'}</p></div>
              <StatusBadge status={a.status} /></li>))}</ul>}</Card>
    </section></div>);
}
