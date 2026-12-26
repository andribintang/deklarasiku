import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, TOKEN_KEY } from '../lib/api';
import { pushLogout } from '../lib/notify';
import type { Role } from '../../shared/config';

export interface User {
  id: number;
  email: string;
  display_name: string;
  role: Role;
  cabang_id: number | null;
  cabang_ids: number[];
  cabang_name?: string | null;
  cabang_names?: string[];
  phone_number: string | null;
  is_active: boolean;
  signature: string | null;
  password_changed?: boolean;
  impersonated_by?: number | null;
}

interface AuthCtx {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: Record<string, any>) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
  setSession: (token: string) => Promise<void>;
  hasRole: (...roles: Role[]) => boolean;
  /** true bila user masih memakai password awal / hasil reset admin → wajib ganti sebelum memakai aplikasi */
  offerPwChange: boolean;
}

const Ctx = createContext<AuthCtx>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const offerPwChange = !!user && user.password_changed === false && !user.impersonated_by;

  const refresh = useCallback(async () => {
    if (!localStorage.getItem(TOKEN_KEY)) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const r = await api.get('/auth/me');
      setUser(r.data.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const setSession = async (token: string) => {
    localStorage.setItem(TOKEN_KEY, token);
    await refresh();
  };

  const value: AuthCtx = {
    user,
    loading,
    async login(email, password) {
      const r = await api.post('/auth/login', { email, password });
      await setSession(r.data.token);
    },
    async register(data) {
      const r = await api.post('/auth/register', data);
      await setSession(r.data.token);
    },
    async logout() {
      await pushLogout();
      // Hapus juga cookie akses file lampiran di server (abaikan bila gagal)
      await api.post('/auth/logout').catch(() => {});
      localStorage.removeItem(TOKEN_KEY);
      setUser(null);
      location.href = '/login';
    },
    refresh,
    setSession,
    hasRole: (...roles) => !!user && roles.includes(user.role),
    offerPwChange,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
