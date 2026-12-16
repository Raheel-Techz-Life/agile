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
  return (<Card className="mx-auto max-w-xl"><h1 className="text-xl font-bold">List an item</h1><form onSubmit={submit} className="mt-4 space-y-4">
    <Field label="Product name"><input className={inputCls} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} required minLength={3} maxLength={140} /></Field>
    <Field label="Description"><textarea className={inputCls} rows={4} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} maxLength={4000} /></Field>
    <div className="grid gap-4 sm:grid-cols-3"><Field label="Category"><select className={inputCls} value={f.category} onChange={e => setF({ ...f, category: e.target.value })}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></Field>
      <Field label="Starting price (₹)"><input type="number" min="1" step="0.01" className={inputCls} value={f.price} onChange={e => setF({ ...f, price: e.target.value })} required /></Field>
      <Field label="Duration (hours)"><input type="number" min="1" max="720" className={inputCls} value={f.hours} onChange={e => setF({ ...f, hours: e.target.value })} required /></Field></div>
    <p className="text-xs text-slate-500">Minimum bid increment is set by the server. Price and deadline can't be changed once bidding starts.</p>
    <ErrorNote msg={err} /><Button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create auction'}</Button></form></Card>);
}
