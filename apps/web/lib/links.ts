// Enlaces de la plataforma. Configurables en build (Amplify > Environment variables);
// los valores por defecto son de ejemplo.
export const TIKTOK_URL = process.env.NEXT_PUBLIC_TIKTOK_URL ?? 'https://www.tiktok.com/@pichanga';
export const INSTAGRAM_URL = process.env.NEXT_PUBLIC_INSTAGRAM_URL ?? 'https://www.instagram.com/pichanga';
export const FACEBOOK_URL = process.env.NEXT_PUBLIC_FACEBOOK_URL ?? 'https://www.facebook.com/pichanga';
export const WHATSAPP_URL = process.env.NEXT_PUBLIC_WHATSAPP_URL ?? 'https://wa.me/51999999999';

/** Transmisión de un evento: la suya si la configuró el organizador; si no, el TikTok de la plataforma. */
export const streamLink = (streamUrl?: string | null) => streamUrl || TIKTOK_URL;
