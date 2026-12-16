import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, when } from '../api';
import { Button, Card, RiskBadge, Spinner, inputCls } from '../components/ui';
const RULES: Record<string, string> = { BID_CONCENTRATION: 'Bid concentration', REPETITIVE_BIDDING: 'Repetitive bidding', PRICE_ESCALATION: 'Price escalation' };
function Alert({ a, reload }: { a: any; reload: () => void }) {
  const [note, setNote] = useState(a.adminDecision?.note ?? ''); const [err, setErr] = useState('');
  async function decide(reviewStatus: string) { setErr(''); try { await api(`/admin/alerts/${a._id}`, { method: 'PATCH', body: { reviewStatus, note } }); reload(); } catch (e: any) { setErr(e.message); } }
  return (<Card><div className="flex flex-wrap items-center justify-between gap-2"><Link to={`/auctions/${a.auction._id}`} className="font-display text-xl hover:text-lacquer">{a.auction.title}</Link>
    <div className="flex items-center gap-2"><RiskBadge level={a.riskCategory} /><span className="font-mono text-lg">{a.riskScore}</span><span className="rounded bg-slate-100 px-2 py-0.5 text-xs">{a.reviewStatus}</span></div></div>
    <p className="mt-2 text-sm text-slate-700">{a.explanation}</p>
    <p className="mt-2 text-xs text-slate-500">Signals (0–100): concentration {Math.round(a.signals.concentration)} · repetition {Math.round(a.signals.repetition)} · escalation {Math.round(a.signals.escalation)} · detector {a.detectorVersion} · {when(a.assessedAt)}</p>
    <div className="mt-2 flex flex-wrap gap-1">{a.triggeredRules.map((r: string) => <span key={r} className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">{RULES[r] ?? r}</span>)}</div>
    <div className="mt-3 flex flex-wrap items-center gap-2"><input aria-label="Decision note" className={`${inputCls} max-w-xs`} placeholder="Reason / note" value={note} onChange={e => setNote(e.target.value)} maxLength={1000} />
      {['Under Review', 'Dismissed', 'Action Required'].map(s => <Button key={s} variant="ghost" onClick={() => decide(s)}>{s}</Button>)}</div>
    {a.adminDecision?.at && <p className="mt-2 text-xs text-slate-500">Last decision {when(a.adminDecision.at)}{a.adminDecision.note ? ` — “${a.adminDecision.note}”` : ''}</p>}{err && <p role="alert" className="mt-2 text-sm text-rose-700">{err}</p>}</Card>);
}
export default function Admin() {
  const [alerts, setAlerts] = useState<any[] | null>(null); const [err, setErr] = useState('');
  const load = () => api('/admin/alerts').then(r => setAlerts(r.alerts)).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  if (err) return <p role="alert" className="text-rose-700">{err}</p>; if (!alerts) return <Spinner />;
  return (<div className="space-y-5"><p className="eyebrow text-lacquer">House review desk</p><h1 className="text-4xl font-light">Lots flagged for a <em>second look</em></h1>
    <p className="text-sm text-slate-600">A high score is a warning, not proof of fraud. Decisions here never ban users or invalidate bids automatically.</p>
    {alerts.length === 0 ? <Card><p className="text-slate-600">No auctions are currently flagged.</p></Card> : alerts.map(a => <Alert key={a._id} a={a} reload={load} />)}</div>);
}
