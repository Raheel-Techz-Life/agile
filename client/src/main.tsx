import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, Link, NavLink, Outlet } from 'react-router-dom';
import { Gavel, LogOut, ShieldAlert } from 'lucide-react';
import './index.css';
import { AuthProvider, useAuth } from './auth';
import { Button, Spinner } from './components/ui';
import Landing from './pages/Landing';
import { Login, Register } from './pages/AuthPages';
import Marketplace from './pages/Marketplace';
import AuctionDetail from './pages/AuctionDetail';
import CreateAuction from './pages/CreateAuction';
import Dashboard from './pages/Dashboard';
import Admin from './pages/Admin';
import NotFound from './pages/NotFound';

function Layout() {
  const { user, logout } = useAuth();
  const link = ({ isActive }: { isActive: boolean }) => `rounded-md px-3 py-1.5 text-sm ${isActive ? 'bg-slate-100 font-semibold' : 'text-slate-600 hover:text-slate-900'}`;
  return (<>
    <header className="border-b border-slate-200 bg-white"><nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-1 px-4 py-3" aria-label="Main">
      <Link to="/" className="mr-4 flex items-center gap-2 text-lg font-bold text-brand-700"><Gavel size={20} aria-hidden />BidShield</Link>
      <NavLink to="/auctions" className={link}>Marketplace</NavLink>
      {user && <NavLink to="/auctions/new" className={link}>Sell</NavLink>}
      {user && <NavLink to="/dashboard" className={link}>Dashboard</NavLink>}
      {user?.role === 'admin' && <NavLink to="/admin" className={link}><span className="inline-flex items-center gap-1"><ShieldAlert size={14} aria-hidden />Review</span></NavLink>}
      <div className="ml-auto flex items-center gap-2">
        {user ? <><span className="text-sm text-slate-600">{user.name}</span><Button variant="ghost" onClick={logout} aria-label="Log out"><LogOut size={14} />Log out</Button></>
          : <><Link to="/login" className="text-sm text-slate-700 hover:underline">Log in</Link><Link to="/register" className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">Sign up</Link></>}
      </div></nav></header>
    <main className="mx-auto max-w-6xl px-4 py-8"><Outlet /></main>
    <footer className="mx-auto max-w-6xl px-4 pb-8 text-xs text-slate-500">Academic prototype. Risk scores are warnings for human review, not proof of fraud.</footer>
  </>);
}
function Protected({ admin, children }: { admin?: boolean; children: React.ReactElement }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (admin && user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode><AuthProvider><BrowserRouter><Routes><Route element={<Layout />}>
    <Route index element={<Landing />} /><Route path="login" element={<Login />} /><Route path="register" element={<Register />} />
    <Route path="auctions" element={<Marketplace />} /><Route path="auctions/new" element={<Protected><CreateAuction /></Protected>} /><Route path="auctions/:id" element={<AuctionDetail />} />
    <Route path="dashboard" element={<Protected><Dashboard /></Protected>} /><Route path="admin" element={<Protected admin><Admin /></Protected>} /><Route path="*" element={<NotFound />} />
  </Route></Routes></BrowserRouter></AuthProvider></React.StrictMode>);
