/** Logo Undangan Beta: tanda amplop + nama. Ganti SVG ini bila logo resmi sudah ada. */
export default function Logo({ href = '/' }: { href?: string }) {
  return (
    <a className="logo" href={href} style={{ fontSize: 26 }} aria-label="Undangan Beta">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <rect x="3" y="7" width="26" height="19" rx="3" fill="#3b1f2b" />
        <path d="M3 9l13 9 13-9" fill="none" stroke="#f2d4cc" strokeWidth="2" />
        <circle cx="16" cy="18" r="3.4" fill="#e5482f" />
      </svg>
      Undangan Beta
    </a>
  );
}
