import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError, CATEGORIES } from '../api';
import { Button, Card, ErrorNote, Field, inputCls } from '../components/ui';
export default function CreateAuction() {
  const nav = useNavigate(); const [f, setF] = useState({ title: '', description: '', category: CATEGORIES[0], price: '', hours: '24' }); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try { const r = await api('/auctions', { method: 'POST', body: { title: f.title, description: f.description, category: f.category, startingPricePaise: Math.round(Number(f.price) * 100), endTime: new Date(Date.now() + Number(f.hours) * 3600_000).toISOString() } }); nav(`/auctions/${r.auction.id}`); }
    catch (x) { setErr(x instanceof ApiError ? (x.details?.join('; ') ?? x.message) : 'Something went wrong.'); } finally { setBusy(false); }
  }
  const closes = new Date(Date.now() + Number(f.hours || 0) * 3600_000);
  return (<Card className="mx-auto max-w-2xl p-8"><p className="eyebrow text-lacquer">Consignment form</p><h1 className="mt-2 text-4xl font-light">Put a lot <em>on the block</em></h1><form onSubmit={submit} className="mt-8 space-y-5">
    <Field label="Lot title"><input className={inputCls} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} required minLength={3} maxLength={140} /></Field>
    <Field label="Lot essay" hint="Condition, provenance, anything a careful bidder would want to know."><textarea className={inputCls} rows={4} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} maxLength={4000} /></Field>
    <div className="grid gap-4 sm:grid-cols-3"><Field label="Category"><select className={inputCls} value={f.category} onChange={e => setF({ ...f, category: e.target.value })}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></Field>
      <Field label="Opening price (₹)"><input type="number" min="1" step="0.01" className={inputCls} value={f.price} onChange={e => setF({ ...f, price: e.target.value })} required /></Field>
      <Field label="Runs for (hours)" hint={Number(f.hours) > 0 ? `Closes ${closes.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : undefined}><input type="number" min="1" max="720" className={inputCls} value={f.hours} onChange={e => setF({ ...f, hours: e.target.value })} required /></Field></div>
    <p className="border-t border-slate-200 pt-4 text-xs leading-5 text-slate-500">The house sets the bid step. Once the first bid lands, the lot can't be edited or withdrawn, and late bids extend the close by up to two minutes.</p>
    <ErrorNote msg={err} /><Button type="submit" disabled={busy}>{busy ? 'Consigning…' : 'Consign this lot'}</Button></form></Card>);
}
