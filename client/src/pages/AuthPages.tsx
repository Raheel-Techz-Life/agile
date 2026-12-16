import { FormEvent, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { Button, Card, ErrorNote, Field, inputCls } from '../components/ui';
function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const { setUser } = useAuth(); const nav = useNavigate();
  const [f, setF] = useState({ name: '', email: '', password: '' }); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try { const body = mode === 'login' ? { email: f.email, password: f.password } : f; const r = await api(`/auth/${mode}`, { method: 'POST', body }); setUser(r.user); nav('/auctions'); }
    catch (x) { setErr(x instanceof ApiError ? (x.details?.join('; ') ?? x.message) : 'Something went wrong.'); } finally { setBusy(false); }
  }
  return (<Card className="mx-auto max-w-md p-8"><p className="eyebrow text-lacquer">{mode === 'login' ? 'Welcome back' : 'Register to bid'}</p><h1 className="mt-2 text-4xl font-light">{mode === 'login' ? <>Take your <em>seat</em></> : <>Get your <em>paddle</em></>}</h1>
    <form onSubmit={submit} className="mt-4 space-y-4">
      {mode === 'register' && <Field label="Name"><input className={inputCls} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} required maxLength={80} /></Field>}
      <Field label="Email"><input type="email" className={inputCls} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} required autoComplete="email" /></Field>
      <Field label="Password"><input type="password" className={inputCls} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} required minLength={mode === 'register' ? 8 : 1} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></Field>
      <ErrorNote msg={err} /><Button type="submit" disabled={busy} className="w-full">{busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}</Button></form>
    <p className="mt-4 text-sm text-slate-600">{mode === 'login' ? <>New here? <Link className="text-lacquer underline" to="/register">Register to bid</Link></> : <>Have an account? <Link className="text-lacquer underline" to="/login">Log in</Link></>}</p></Card>);
}
export const Login = () => <AuthForm mode="login" />; export const Register = () => <AuthForm mode="register" />;
