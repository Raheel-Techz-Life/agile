import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, Link, NavLink, Outlet } from 'react-router-dom';
import { Gavel, LogOut, ShieldAlert } from 'lucide-react';
import './index.css';
import { AuthProvider, useAuth } from './auth';
import { ToastProvider } from './components/toast';
import { Button, Spinner } from './components/ui';
import { useDemo } from './hooks/live';
import Landing from './pages/Landing';
import { Login, Register } from './pages/AuthPages';
import Marketplace from './pages/Marketplace';
import AuctionDetail from './pages/AuctionDetail';
import CreateAuction from './pages/CreateAuction';
import Dashboard from './pages/Dashboard';
import Admin from './pages/Admin';
import NotFound from './pages/NotFound';

function Layout() {
  const { user, logout } = useAuth(); const demo = useDemo();
  const reset = async () => { if (!confirm('Start again with fresh sample lots? Your demo bids will be cleared.')) return; (await import('./demo/engine')).resetDemo(); location.assign('/'); };
  const link = ({ isActive }: { isActive: boolean }) => `eyebrow border-b py-1 transition ${isActive ? 'border-lacquer text-ink' : 'border-transparent text-slate-500 hover:text-ink'}`;
  return (<div className="flex min-h-screen flex-col">
    <header className="sticky top-0 z-40 border-b border-slate-300 bg-paper/90 backdrop-blur"><nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3" aria-label="Main">
      <Link to="/" className="mr-2 flex items-baseline gap-2"><Gavel size={18} className="self-center text-lacquer" aria-hidden />
        <span className="font-display text-2xl font-medium italic tracking-tight text-ink">BidShield</span><span className="eyebrow hidden text-slate-400 sm:inline">Auction&nbsp;house</span></Link>
      <NavLink to="/auctions" end className={link}>Catalogue</NavLink>
      {user && <NavLink to="/auctions/new" className={link}>Consign</NavLink>}
      {user && <NavLink to="/dashboard" className={link}>My paddle</NavLink>}
      {user?.role === 'admin' && <NavLink to="/admin" className={link}><span className="inline-flex items-center gap-1"><ShieldAlert size={12} aria-hidden />Review</span></NavLink>}
      <div className="ml-auto flex items-center gap-3">
        {user ? <><span className="hidden text-sm text-slate-600 sm:inline">{user.name}</span><Button variant="ghost" onClick={logout} aria-label="Log out" className="px-3 py-1.5"><LogOut size={14} />Log out</Button></>
          : <><Link to="/login" className="eyebrow text-slate-600 hover:text-ink">Log in</Link><Link to="/register" className="rounded-md bg-ink px-3.5 py-1.5 text-sm font-medium text-paper hover:bg-slate-800">Register to bid</Link></>}
      </div></nav></header>
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10"><Outlet /></main>
    <footer className="border-t border-slate-300"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-6">
      <span className="font-display italic text-slate-600">BidShield</span>
      <span className="eyebrow text-slate-500">Academic prototype · Risk scores are warnings for human review, not proof of fraud</span>
      {demo && <p className="w-full text-xs text-slate-500">Demo mode: sample lots and simulated bidders. Your bids are saved in this browser only. <button onClick={reset} className="text-lacquer underline">Reset demo</button></p>}</div></footer>
  </div>);
}
function Protected({ admin, children }: { admin?: boolean; children: React.ReactElement }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (admin && user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode><AuthProvider><ToastProvider><BrowserRouter><Routes><Route element={<Layout />}>
    <Route index element={<Landing />} /><Route path="login" element={<Login />} /><Route path="register" element={<Register />} />
    <Route path="auctions" element={<Marketplace />} /><Route path="auctions/new" element={<Protected><CreateAuction /></Protected>} /><Route path="auctions/:id" element={<AuctionDetail />} />
    <Route path="dashboard" element={<Protected><Dashboard /></Protected>} /><Route path="admin" element={<Protected admin><Admin /></Protected>} /><Route path="*" element={<NotFound />} />
  </Route></Routes></BrowserRouter></ToastProvider></AuthProvider></React.StrictMode>);
