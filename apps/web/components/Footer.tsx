import Link from 'next/link';
import { Logo } from '@/components/Logo';
import type { ReactNode } from 'react';
import { FACEBOOK_URL, INSTAGRAM_URL, TIKTOK_URL, WHATSAPP_URL } from '@/lib/links';

const SOCIALS: { name: string; href: string; icon: ReactNode }[] = [
  {
    name: 'TikTok',
    href: TIKTOK_URL,
    icon: (
      <path d="M16.6 3c.3 2.4 1.7 4 4 4.2v3.1c-1.5 0-2.9-.5-4-1.2v6.3c0 3.5-2.4 5.6-5.4 5.6-3 0-5.4-2.3-5.4-5.3 0-3.3 2.8-5.6 6-5.2v3.2c-1.5-.4-2.9.5-2.9 2 0 1.2 1 2.1 2.2 2.1 1.4 0 2.3-1 2.3-2.5V3h3.2z" />
    ),
  },
  {
    name: 'Instagram',
    href: INSTAGRAM_URL,
    icon: (
      <path d="M7.5 2h9A5.5 5.5 0 0 1 22 7.5v9a5.5 5.5 0 0 1-5.5 5.5h-9A5.5 5.5 0 0 1 2 16.5v-9A5.5 5.5 0 0 1 7.5 2zm0 2A3.5 3.5 0 0 0 4 7.5v9A3.5 3.5 0 0 0 7.5 20h9a3.5 3.5 0 0 0 3.5-3.5v-9A3.5 3.5 0 0 0 16.5 4h-9zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm5.3-3.2a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4z" />
    ),
  },
  {
    name: 'Facebook',
    href: FACEBOOK_URL,
    icon: (
      <path d="M13.5 22v-8.2h2.8l.5-3.3h-3.3V8.4c0-1 .4-1.7 1.8-1.7H17V3.8c-.3 0-1.3-.2-2.5-.2-2.5 0-4.2 1.5-4.2 4.3v2.6H7.5v3.3h2.8V22h3.2z" />
    ),
  },
  {
    name: 'WhatsApp',
    href: WHATSAPP_URL,
    icon: (
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.08-.3-.15-1.26-.46-2.39-1.48a8.9 8.9 0 0 1-1.65-2.06c-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2-1.41.25-.7.25-1.29.18-1.41-.07-.12-.27-.2-.57-.35m-5.42 7.4h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88 2.64 0 5.12 1.03 6.99 2.9a9.83 9.83 0 0 1 2.89 6.99c0 5.45-4.44 9.89-9.88 9.89m8.41-18.3A11.8 11.8 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.9 11.9 0 0 0 5.69 1.45h.01c6.55 0 11.89-5.34 11.89-11.89 0-3.18-1.24-6.17-3.48-8.41z" />
    ),
  },
];

export function Footer() {
  return (
    <footer className="mt-10 border-t border-stone-200 bg-white">
      <div className="mx-auto grid max-w-3xl gap-6 px-4 py-8 sm:grid-cols-3">
        <div>
          <p className="font-display text-2xl font-extrabold uppercase tracking-wide text-brand-700">
            <Logo size={32} />
          </p>
          <p className="mt-2 text-sm text-stone-600">Pichangas de básquet, fútbol y más: cupos, listas, equipos parejos y marcador en vivo.</p>
        </div>

        <nav aria-label="Enlaces del sitio">
          <p className="text-sm font-semibold text-stone-900">Explora</p>
          <ul className="mt-2 space-y-1 text-sm text-stone-600">
            <li>
              <Link href="/" className="hover:text-brand-700 hover:underline">
                Próximas pichangas
              </Link>
            </li>
            <li>
              <Link href="/organizers" className="hover:text-brand-700 hover:underline">
                Organizadores
              </Link>
            </li>
            <li>
              <Link href="/profile" className="hover:text-brand-700 hover:underline">
                Mi perfil
              </Link>
            </li>
            <li>
              <Link href="/privacidad" className="hover:text-brand-700 hover:underline">
                Política de privacidad
              </Link>
            </li>
          </ul>
        </nav>

        <div>
          <p className="text-sm font-semibold text-stone-900">Síguenos</p>
          <ul className="mt-2 flex gap-2">
            {SOCIALS.map((s) => (
              <li key={s.name}>
                <a
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${s.name} de Pichanga (se abre en una pestaña nueva)`}
                  title={s.name}
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-stone-200 text-stone-600 transition hover:border-brand-500 hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true" focusable="false">
                    {s.icon}
                  </svg>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="border-t border-stone-100 py-4 text-center text-xs text-stone-500">
        © {new Date().getFullYear()} Pichanga · Hecho en Lima para los que no se pierden una.
      </div>
    </footer>
  );
}
