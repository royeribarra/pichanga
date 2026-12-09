/** Moneda dorada (marca "ya pagó"). SVG propio para que se vea igual en todos los sistemas, a diferencia del emoji. */
export function CoinIcon({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      className={`inline-block shrink-0 align-[-0.2em] ${className}`}
    >
      <circle cx="12" cy="12" r="10.5" fill="#f5b50a" stroke="#b07a00" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="7.4" fill="none" stroke="#b07a00" strokeWidth="1.1" opacity="0.7" />
      <path d="M12 6.8v10.4M14.6 9.2c-.4-.8-1.4-1.3-2.6-1.3-1.5 0-2.6.8-2.6 1.9 0 2.6 5.4 1.3 5.4 4 0 1.1-1.1 2-2.8 2-1.3 0-2.4-.6-2.9-1.5" fill="none" stroke="#7a5200" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
