import { FormEvent, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { useDemo } from '../hooks/live';
import { Button, Card, ErrorNote, Field, inputCls } from '../components/ui';
function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const { setUser } = useAuth(); const nav = useNavigate();
  const [f, setF] = useState({ name: '', email: '', password: '' }); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const demo = useDemo();
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try { const body = mode === 'login' ? { email: f.email, password: f.password } : f; const r = await api(`/auth/${mode}`, { method: 'POST', body }); setUser(r.user); nav('/auctions'); }
    catch (x) { setErr(x instanceof ApiError ? (x.details?.join('; ') ?? x.message) : 'Something went wrong.'); } finally { setBusy(false); }
  }
  async function enter(email: string) { setErr(''); try { const r = await api('/auth/login', { method: 'POST', body: { email } }); setUser(r.user); nav('/auctions'); } catch (x: any) { setErr(x.message); } }
  return (<Card className="mx-auto max-w-md p-8"><p className="eyebrow text-lacquer">{mode === 'login' ? 'Welcome back' : 'Register to bid'}</p><h1 className="mt-2 text-4xl font-light">{mode === 'login' ? <>Take your <em>seat</em></> : <>Get your <em>paddle</em></>}</h1>
    <form onSubmit={submit} className="mt-4 space-y-4">
      {mode === 'register' && <Field label="Name"><input className={inputCls} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} required maxLength={80} /></Field>}
      <Field label="Email"><input type="email" className={inputCls} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} required autoComplete="email" /></Field>
      <Field label="Password"><input type="password" className={inputCls} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} required minLength={mode === 'register' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></Field>
      <ErrorNote msg={err} /><Button type="submit" disabled={busy} className="w-full">{busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}</Button></form>
    <p className="mt-4 text-sm text-slate-600">{mode === 'login' ? <>New here? <Link className="text-lacquer underline" to="/register">Register to bid</Link></> : <>Have an account? <Link className="text-lacquer underline" to="/login">Log in</Link></>}</p>
    {demo && <div className="mt-6 border-t border-slate-200 pt-5"><p className="eyebrow text-slate-500">Or continue as</p>
      <div className="mt-3 grid grid-cols-3 gap-2">{[['Mira', 'mira', 'Bidder'], ['Kabir', 'kabir', 'Bidder'], ['Admin', 'admin', 'Reviewer']].map(([n, id, role]) =>
        <button key={id} type="button" onClick={() => enter(`${id}@demo.bidshield.local`)} className="rounded-md border border-slate-300 px-2 py-2 text-sm font-medium hover:border-ink">{n}<span className="block text-xs font-normal text-slate-500">{role}</span></button>)}</div>
      <p className="mt-3 text-xs leading-5 text-slate-500">This is a demo, so passwords are not checked or saved. Please don't type a real one.</p></div>}</Card>);
}
export const Login = () => <AuthForm mode="login" />; export const Register = () => <AuthForm mode="register" />;
