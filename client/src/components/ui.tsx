import { ReactNode } from 'react';
export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`rounded-xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}>{children}</div>;
export const Button = ({ variant = 'primary', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' }) =>
  <button {...p} className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 ${variant === 'primary' ? 'bg-brand-600 text-white hover:bg-brand-700' : variant === 'danger' ? 'bg-rose-600 text-white hover:bg-rose-700' : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'} ${p.className ?? ''}`} />;
export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="block text-sm font-medium text-slate-700">{label}<div className="mt-1 font-normal">{children}</div></label>;
export const inputCls = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600';
export const RiskBadge = ({ level }: { level: string }) => {
  const c = level === 'High' ? 'bg-rose-100 text-rose-800' : level === 'Medium' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800';
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${c}`}>{level} risk</span>;
};
export const StatusBadge = ({ status }: { status: string }) => {
  const c = status === 'Active' ? 'bg-emerald-100 text-emerald-800' : status === 'Ended' ? 'bg-slate-200 text-slate-700' : 'bg-rose-100 text-rose-800';
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${c}`}>{status}</span>;
};
export const ErrorNote = ({ msg }: { msg: string }) => msg ? <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{msg}</p> : null;
export const Spinner = () => <p className="py-10 text-center text-sm text-slate-500">Loading…</p>;
