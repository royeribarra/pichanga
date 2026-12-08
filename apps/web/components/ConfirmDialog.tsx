'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

interface Props {
  title: string;
  /** Qué puede pasar al confirmar. */
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  /** Si se define, muestra un campo de texto y entrega su valor al confirmar. */
  reasonLabel?: string;
  busy?: boolean;
  onConfirm: (reason?: string) => void;
  onCancel: () => void;
}

/**
 * Pop-up modal accesible basado en <dialog>: foco atrapado, Esc cierra y el fondo queda inerte.
 */
export function ConfirmDialog({ title, children, confirmLabel, cancelLabel = 'Volver', tone = 'danger', reasonLabel, busy, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const reasonId = useId();
  const [reason, setReason] = useState('');

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
      className="m-auto w-[min(92vw,28rem)] rounded-2xl border border-stone-200 bg-white p-0 text-stone-900 shadow-xl backdrop:bg-black/60"
    >
      <div className="space-y-3 p-5">
        <h2 id={titleId} className="text-lg font-bold">
          {title}
        </h2>
        <div className="space-y-2 text-sm text-stone-700">{children}</div>
        {reasonLabel && (
          <div>
            <label htmlFor={reasonId} className="label">
              {reasonLabel}
            </label>
            <textarea id={reasonId} rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className="input" />
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button type="button" autoFocus className="btn-ghost" disabled={busy} onClick={onCancel}>
            {cancelLabel}
          </button>
          <button type="button" className={tone === 'danger' ? 'btn-danger' : 'btn-primary'} disabled={busy} onClick={() => onConfirm(reason.trim() || undefined)}>
            {busy ? 'Procesando…' : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
