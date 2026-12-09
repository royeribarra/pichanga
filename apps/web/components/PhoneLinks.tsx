import { formatPhone, telLink, whatsappLink } from '@/lib/phone';

/** Número con atajos para escribir por WhatsApp o llamar. En modo `compact` va en una línea, para listas. */
export function PhoneLinks({ phone, compact = false }: { phone: string; compact?: boolean }) {
  const shown = formatPhone(phone);
  const wa = (
    <a
      href={whatsappLink(phone)}
      target="_blank"
      rel="noopener noreferrer"
      className={compact ? 'font-semibold text-brand-700 underline' : 'btn-primary'}
      aria-label={`Escribir por WhatsApp al ${shown} (se abre en una pestaña nueva)`}
    >
      WhatsApp
    </a>
  );
  const call = (
    <a href={telLink(phone)} className={compact ? 'font-semibold text-brand-700 underline' : 'btn-ghost'} aria-label={`Llamar al ${shown}`}>
      Llamar
    </a>
  );
  if (compact) {
    return (
      <span className="text-sm">
        {shown} · {wa} · {call}
      </span>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-semibold tabular-nums">{shown}</span>
      {wa}
      {call}
    </div>
  );
}
