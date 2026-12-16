import { ReactNode } from 'react';

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <div className={`rounded-md border border-slate-200 bg-card p-5 shadow-[0_1px_0_rgba(29,26,21,.04)] ${className}`}>{children}</div>;

export const Button = ({ variant = 'primary', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'accent' | 'ghost' | 'danger' }) =>
  <button {...p} className={`inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-45 focus:outline-none focus-visible:ring-2 focus-visible:ring-lacquer focus-visible:ring-offset-2 focus-visible:ring-offset-paper ${
    variant === 'primary' ? 'bg-ink text-paper hover:bg-slate-800'
      : variant === 'accent' ? 'bg-lacquer text-white hover:bg-lacquer-dark'
      : variant === 'danger' ? 'bg-rose-700 text-white hover:bg-rose-800'
      : 'border border-slate-300 bg-transparent text-slate-800 hover:border-ink'} ${p.className ?? ''}`} />;

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) =>
  <label className="block"><span className="eyebrow text-slate-600">{label}</span><div className="mt-1.5">{children}</div>{hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}</label>;

export const inputCls = 'w-full rounded-md border border-slate-300 bg-card px-3 py-2 text-sm text-ink placeholder:text-slate-400 focus:border-ink focus:outline-none focus:ring-1 focus:ring-ink';

export const Eyebrow = ({ children, className = '' }: { children: ReactNode; className?: string }) => <p className={`eyebrow text-slate-500 ${className}`}>{children}</p>;

const tag = 'inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.12em]';
export const RiskBadge = ({ level }: { level: string }) => {
  const c = level === 'High' ? 'bg-rose-100 text-rose-800' : level === 'Medium' ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800';
  return <span className={`${tag} ${c}`}>{level} risk</span>;
};
export const StatusBadge = ({ status }: { status: string }) => {
  const c = status === 'Active' ? 'bg-emerald-100 text-emerald-800' : status === 'Ended' ? 'bg-slate-200 text-slate-700' : 'bg-rose-100 text-rose-800';
  return <span className={`${tag} ${c}`}>{status === 'Ended' ? 'Closed' : status === 'Active' ? 'Open' : status}</span>;
};
export const Tag = ({ children, className = '' }: { children: ReactNode; className?: string }) => <span className={`${tag} ${className}`}>{children}</span>;
export const ErrorNote = ({ msg }: { msg: string }) => msg ? <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{msg}</p> : null;
export const Spinner = () => <p className="eyebrow py-10 text-center text-slate-500">Loading…</p>;
export const PageTitle = ({ eyebrow, title, children }: { eyebrow?: string; title: ReactNode; children?: ReactNode }) =>
  <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-300 pb-5">
    <div>{eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}<h1 className="mt-1 text-4xl font-medium leading-tight sm:text-5xl">{title}</h1></div>{children}</div>;
