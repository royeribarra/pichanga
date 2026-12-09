'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, tokenStore } from './api';
import { dropPushSubscription, syncPushSubscription } from './push';
import type { Organizer, User } from './types';

/** Cuenta de Google sin registro en Pichanga: falta elegir alias y deportes. */
export interface GoogleSignup {
  needsSignup: true;
  email: string;
  name: string | null;
  suggestedAlias: string | null;
}
interface AuthCtx {
  user: User | null;
  /** Organizadores a los que pertenece (vacío = jugador común). null mientras carga. */
  organizers: Organizer[] | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: Record<string, unknown>) => Promise<void>;
  /** Entra con Google. Devuelve los datos para completar el registro si la cuenta es nueva, o null si ya entró. */
  googleLogin: (credential: string) => Promise<GoogleSignup | null>;
  googleRegister: (data: Record<string, unknown>) => Promise<void>;
  updateProfile: (data: { alias?: string; name?: string; phone?: string; sports?: { sport: string; position: string | null }[] }) => Promise<void>;
  logout: () => void;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [organizers, setOrganizers] = useState<Organizer[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return setOrganizers(null);
    void syncPushSubscription();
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
    googleLogin: async (credential) => {
      const r = await api<{ token: string; user: User } | GoogleSignup>('/auth/google', { method: 'POST', body: { credential } });
      if ('needsSignup' in r) return r;
      finish(r);
      return null;
    },
    googleRegister: async (data) => finish(await api('/auth/google/register', { method: 'POST', body: data })),
    updateProfile: async (data) => setUser(await api<User>('/auth/me', { method: 'PATCH', body: data })),
    logout: () => {
      void (async () => {
        // 1) Quitar la suscripción push de este dispositivo (necesita el token). Como mucho 3 s: sin conexión no
        //    debe impedir cerrar sesión.
        await Promise.race([dropPushSubscription(), new Promise((r) => setTimeout(r, 3000))]);
        // 2) Borrar la sesión guardada en el navegador.
        tokenStore.clear();
        setUser(null);
        // 3) Ir a la portada recargando: se descarta todo lo que había en memoria (perfil, organizadores, datos
        //    cargados, conexión en vivo). `replace` evita que "atrás" vuelva a la página privada.
        window.location.replace('/');
      })();
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth fuera de AuthProvider');
  return c;
}
