import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { api } from './api';
export interface User { id: string; name: string; role: 'user' | 'admin' }
const Ctx = createContext<{ user: User | null; loading: boolean; setUser: (u: User | null) => void; logout: () => Promise<void> }>(null!);
export const useAuth = () => useContext(Ctx);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null); const [loading, setLoading] = useState(true);
  useEffect(() => { api<{ user: User | null }>('/auth/me').then(r => setUser(r.user)).catch(() => setUser(null)).finally(() => setLoading(false)); }, []);
  const logout = async () => { await api('/auth/logout', { method: 'POST' }); setUser(null); };
  return <Ctx.Provider value={{ user, loading, setUser, logout }}>{children}</Ctx.Provider>;
}
