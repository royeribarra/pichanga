/**
 * Versión y fecha de la política de privacidad vigente. Si cambia el texto de app/privacidad/page.tsx, actualiza
 * estas dos constantes y `PRIVACY_POLICY_VERSION` en apps/api/src/domain/legal.ts.
 */
export const PRIVACY_POLICY_VERSION = '1.2';
export const PRIVACY_POLICY_DATE = '8 de diciembre de 2026';

/**
 * Datos de quien es responsable del tratamiento (titular del banco de datos). Son de la persona o empresa que opera la
 * plataforma, así que se configuran con variables de entorno (en Amplify, junto a las demás NEXT_PUBLIC_*).
 */
export const LEGAL = {
  name: process.env.NEXT_PUBLIC_LEGAL_NAME,
  id: process.env.NEXT_PUBLIC_LEGAL_ID,
  address: process.env.NEXT_PUBLIC_LEGAL_ADDRESS,
  email: process.env.NEXT_PUBLIC_PRIVACY_EMAIL,
} as const;

export const LEGAL_LABELS: Record<keyof typeof LEGAL, string> = {
  name: 'Razón social o nombre completo',
  id: 'RUC o DNI',
  address: 'Domicilio',
  email: 'Correo para solicitudes de datos personales',
};

/** Campos del responsable que aún no se configuraron. */
export const legalMissing = (Object.keys(LEGAL) as (keyof typeof LEGAL)[]).filter((k) => !LEGAL[k]);
