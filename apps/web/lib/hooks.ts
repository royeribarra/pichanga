'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { API_URL, ApiError, api } from './api';

/**
 * Carga un recurso y lo refresca cuando el servidor emite 'event:update' para el evento.
 * Los asistentes reciben cambios de marcador/cronómetro/reservas sin recargar.
 */
export function useLiveResource<T>(path: string | null, eventId: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const pathRef = useRef(path);
  pathRef.current = path;

  const reload = useCallback(async () => {
    if (!pathRef.current) return;
    try {
      setData(await api<T>(pathRef.current));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error de conexión');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    reload();
  }, [path, reload]);

  useEffect(() => {
    if (!eventId) return;
    const socket = io(API_URL, { transports: ['websocket', 'polling'] });
    socket.on('connect', () => socket.emit('join', eventId));
    socket.on('event:update', () => reload());
    // Respaldo si el socket se corta: refresco periódico liviano.
    const poll = setInterval(reload, 15000);
    return () => {
      clearInterval(poll);
      socket.disconnect();
    };
  }, [eventId, reload]);

  return { data, error, loading, reload, setData };
}

/** Cuenta regresiva local anclada al reloj del servidor (evita desfase entre dispositivos). */
export function useCountdown(remainingMs: number, running: boolean, snapshotId: number) {
  const [now, setNow] = useState(() => Date.now());
  const receivedAt = useRef(Date.now());
  // Cada snapshot nuevo del servidor (serverNow distinto) reinicia el ancla local.
  useEffect(() => {
    receivedAt.current = Date.now();
    setNow(Date.now());
  }, [snapshotId]);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [running]);
  if (!running) return remainingMs;
  return Math.max(0, remainingMs - Math.max(0, now - receivedAt.current));
}

export const formatClock = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
