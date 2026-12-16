import { createContext, ReactNode, useCallback, useContext, useState } from 'react';
import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';

export interface Toast { tone?: 'info' | 'success' | 'warn' | 'error'; title: string; body?: string; action?: { label: string; onClick: () => void }; ms?: number }
const Ctx = createContext<(t: Toast) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<(Toast & { id: number })[]>([]);
  const dismiss = useCallback((id: number) => setList(l => l.filter(t => t.id !== id)), []);
  const push = useCallback((t: Toast) => {
    const id = Date.now() + Math.random();
    setList(l => [...l.slice(-3), { ...t, id }]);
    setTimeout(() => dismiss(id), t.ms ?? (t.action ? 9000 : 5000));
  }, [dismiss]);
  const style = { info: 'border-blue-200', success: 'border-emerald-200', warn: 'border-amber-300', error: 'border-rose-300' };
  const icon = { info: <Info size={18} className="text-blue-600" />, success: <CheckCircle2 size={18} className="text-emerald-600" />,
    warn: <TriangleAlert size={18} className="text-amber-600" />, error: <TriangleAlert size={18} className="text-rose-600" /> };
  return (<Ctx.Provider value={push}>{children}
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 sm:items-end">
      {list.map(t => { const tone = t.tone ?? 'info'; return (
        <div key={t.id} role="status" className={`toast-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border bg-white p-3.5 shadow-lg ${style[tone]}`}>
          <span className="mt-0.5" aria-hidden>{icon[tone]}</span>
          <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-slate-900">{t.title}</p>{t.body && <p className="mt-0.5 text-sm text-slate-600">{t.body}</p>}
            {t.action && <button className="mt-2 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700" onClick={() => { t.action!.onClick(); dismiss(t.id); }}>{t.action.label}</button>}</div>
          <button aria-label="Dismiss" className="rounded p-0.5 text-slate-400 hover:text-slate-700" onClick={() => dismiss(t.id)}><X size={16} /></button>
        </div>); })}
    </div></Ctx.Provider>);
}
