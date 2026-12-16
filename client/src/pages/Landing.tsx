import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Eye, Gavel, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';
import { Card } from '../components/ui';

export default function Landing() {
  return <div className="space-y-20 pb-10">
    <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-6 py-16 text-white shadow-2xl shadow-slate-200 sm:px-12 lg:px-16">
      <div className="absolute -right-24 -top-32 h-96 w-96 rounded-full bg-blue-500/20 blur-3xl" />
      <div className="absolute -bottom-40 left-1/3 h-96 w-96 rounded-full bg-cyan-400/10 blur-3xl" />
      <div className="relative grid items-center gap-12 lg:grid-cols-[1.05fr_.95fr]">
        <div>
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold tracking-wide text-blue-200">
            <Sparkles size={14} /> TRUSTED BIDDING, MADE SIMPLE
          </div>
          <h1 className="max-w-2xl text-5xl font-bold leading-[1.05] tracking-tight sm:text-6xl">Bid with confidence.<br /><span className="text-blue-400">Sell with clarity.</span></h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-slate-300">A modern auction marketplace with server-checked bids and transparent signals that help people spot unusual activity.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/auctions" className="inline-flex items-center gap-2 rounded-xl bg-blue-500 px-5 py-3 font-semibold text-white shadow-lg shadow-blue-500/25 transition hover:bg-blue-400">Explore marketplace <ArrowRight size={17} /></Link>
            <Link to="/register" className="rounded-xl border border-white/20 bg-white/10 px-5 py-3 font-semibold text-white transition hover:bg-white/15">Start selling</Link>
          </div>
          <div className="mt-10 flex flex-wrap gap-x-6 gap-y-3 text-sm text-slate-300">
            {['No hidden fees', 'Human-reviewed alerts', 'Secure by design'].map(text => <span key={text} className="inline-flex items-center gap-2"><CheckCircle2 size={16} className="text-cyan-300" />{text}</span>)}
          </div>
        </div>
        <div className="relative mx-auto w-full max-w-md">
          <div className="absolute -inset-4 rounded-3xl bg-blue-500/20 blur-2xl" />
          <div className="relative rounded-2xl border border-white/15 bg-white/10 p-3 shadow-2xl backdrop-blur">
            <div className="rounded-xl bg-white p-5 text-slate-900">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div><p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Live auction</p><p className="mt-1 font-bold">Vintage Leica M6</p></div>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">● Active</span>
              </div>
              <div className="my-6 flex items-end justify-between"><div><p className="text-sm text-slate-500">Current bid</p><p className="text-3xl font-bold tracking-tight">₹82,500</p></div><div className="text-right"><p className="text-sm text-slate-500">Ends in</p><p className="font-semibold text-blue-600">02h 18m</p></div></div>
              <div className="mb-5 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full w-3/4 rounded-full bg-gradient-to-r from-blue-500 to-cyan-400" /></div>
              <div className="flex items-center justify-between text-xs text-slate-500"><span>14 bids</span><span className="inline-flex items-center gap-1 text-emerald-600"><ShieldCheck size={14} /> Bidding looks healthy</span></div>
              <button className="mt-5 w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white">View auction</button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section className="grid gap-8 sm:grid-cols-3">
      <div><p className="text-3xl font-bold text-slate-900">100%</p><p className="mt-1 text-sm text-slate-500">Server-validated bids</p></div>
      <div><p className="text-3xl font-bold text-slate-900">3 signals</p><p className="mt-1 text-sm text-slate-500">Explainable risk detection</p></div>
      <div><p className="text-3xl font-bold text-slate-900">0 bans</p><p className="mt-1 text-sm text-slate-500">Humans always make the call</p></div>
    </section>

    <section>
      <div className="mx-auto max-w-2xl text-center"><p className="text-sm font-bold uppercase tracking-widest text-blue-600">Built for trust</p><h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">The good kind of auction excitement</h2><p className="mt-3 text-slate-600">Everything you need to participate confidently, without turning a risk score into a verdict.</p></div>
      <div className="mt-10 grid gap-5 sm:grid-cols-3">
        {[[Gavel, 'Server-checked bids', 'Every bid is validated against live auction state. Prices and deadlines are never trusted from the browser.'], [TrendingUp, 'Explainable signals', 'Concentration, repetition, and price escalation become a plain-language score.'], [Eye, 'Humans decide', 'Alerts go to an administrator. Nothing is banned or invalidated automatically.']].map(([I, t, d]: any) =>
          <Card key={t} className="border-slate-200/80 p-6 transition hover:-translate-y-1 hover:shadow-lg"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><I size={22} aria-hidden /></div><h2 className="mt-5 font-semibold text-slate-900">{t}</h2><p className="mt-2 text-sm leading-6 text-slate-600">{d}</p></Card>)}
      </div>
    </section>
  </div>;
}
