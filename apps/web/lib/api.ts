export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

const TOKEN_KEY = 'pichanga_token';

export const tokenStore = {
  get: () => (typeof window === 'undefined' ? null : localStorage.getItem(TOKEN_KEY)),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function parseError(res: Response) {
  try {
    const body = await res.json();
    const msg = Array.isArray(body.message) ? body.message.join('. ') : body.message;
    return msg ?? res.statusText;
  } catch {
    return res.statusText;
  }
}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = tokenStore.get();
  const res = await fetch(`${API_URL}/api${path}`, {
    method: init.method ?? 'GET',
    headers: {
      ...(init.body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (!res.ok) throw new ApiError(res.status, await parseError(res));
  return res.json() as Promise<T>;
}

export async function uploadProof(reservationId: string, file: File) {
  const fd = new FormData();
  fd.append('file', file);
  const token = tokenStore.get();
  const res = await fetch(`${API_URL}/api/reservations/${reservationId}/proof`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: fd,
  });
  if (!res.ok) throw new ApiError(res.status, await parseError(res));
  return res.json();
}

/** URL pública del logo; la versión cambia al subir uno nuevo (rompe el caché del navegador). */
export const organizerLogoUrl = (id: string, version: number) => `${API_URL}/api/organizers/${id}/logo?v=${version}`;

export async function uploadOrganizerLogo(organizerId: string, file: File) {
  const fd = new FormData();
  fd.append('file', file);
  const token = tokenStore.get();
  const res = await fetch(`${API_URL}/api/organizers/${organizerId}/logo`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: fd,
  });
  if (!res.ok) throw new ApiError(res.status, await parseError(res));
  return res.json();
}

/** El comprobante requiere autenticación, así que se baja como blob. */
export async function fetchProofUrl(reservationId: string) {
  const token = tokenStore.get();
  const res = await fetch(`${API_URL}/api/reservations/${reservationId}/proof`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new ApiError(res.status, await parseError(res));
  return URL.createObjectURL(await res.blob());
}
