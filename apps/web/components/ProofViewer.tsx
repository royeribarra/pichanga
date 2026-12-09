'use client';
import { useEffect, useState } from 'react';
import { ApiError, fetchProofUrl } from '@/lib/api';
/**
 * Captura del comprobante (se descarga con la sesión del host; no es una URL pública).
 * `autoLoad` la muestra de entrada; si no, con el botón "Ver comprobante".
 */
export function ProofViewer({ reservationId, autoLoad = false }: { reservationId: string; autoLoad?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () =>
    fetchProofUrl(reservationId)
      .then(setUrl)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'No se pudo cargar el comprobante'));
  useEffect(() => {
    if (autoLoad) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLoad, reservationId]);
  if (url) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" title="Abrir en grande">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="Comprobante de pago" className="mt-2 max-h-80 rounded-lg border" />
      </a>
    );
  }
  return (
    <>
      {!autoLoad && (
        <button className="btn-ghost" onClick={() => void load()}>
          Ver comprobante
        </button>
      )}
      {autoLoad && !error && <p className="text-sm text-stone-500">Cargando comprobante…</p>}
      {error && <span className="ml-2 rounded-md bg-red-50 px-2 py-1 text-xs text-red-700">{error}</span>}
    </>
  );
}
