/** Paginación simple: Anterior · Página X de Y · Siguiente. No se muestra si hay una sola página. */
export function Pagination({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Paginación" className="flex items-center justify-between gap-2 text-sm">
      <button type="button" className="btn-ghost" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        <span aria-hidden="true">←</span> Anterior
      </button>
      <span aria-current="page" aria-live="polite">
        Página <strong>{page}</strong> de {pages}
      </span>
      <button type="button" className="btn-ghost" disabled={page >= pages} onClick={() => onChange(page + 1)}>
        Siguiente <span aria-hidden="true">→</span>
      </button>
    </nav>
  );
}
