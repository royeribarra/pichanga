'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, tokenStore } from './api';
import type { Organizer, User } from './types';

interface AuthCtx {
  user: User | null;
  /** Organizadores a los que pertenece (vacío = jugador común). null mientras carga. */
  organizers: Organizer[] | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: Record<string, unknown>) => Promise<void>;
  updateProfile: (data: { alias?: string; name?: string; position?: string }) => Promise<void>;
  logout: () => void;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [organizers, setOrganizers] = useState<Organizer[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return setOrganizers(null);
    api<Organizer[]>('/organizers/mine').then(setOrganizers).catch(() => setOrganizers([]));
  }, [user]);

  useEffect(() => {
    if (!tokenStore.get()) {
      setLoading(false);
      return;
    }
    api<User>('/auth/me')
      .then(setUser)
      .catch(() => tokenStore.clear())
      .finally(() => setLoading(false));
  }, []);

  const finish = useCallback((r: { token: string; user: User }) => {
    tokenStore.set(r.token);
    setUser(r.user);
  }, []);

  const value: AuthCtx = {
    user,
    organizers,
    loading,
    login: async (email, password) => finish(await api('/auth/login', { method: 'POST', body: { email, password } })),
    register: async (data) => finish(await api('/auth/register', { method: 'POST', body: data })),
    updateProfile: async (data) => setUser(await api<User>('/auth/me', { method: 'PATCH', body: data })),
    logout: () => {
      tokenStore.clear();
      setUser(null);
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth fuera de AuthProvider');
  return c;
}
