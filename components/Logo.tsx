/** Logo Undangan Beta untuk header halaman aplikasi. */
export default function Logo({ href = '/' }: { href?: string }) {
  return (
    <a className="logo" href={href} aria-label="Undangan Beta">
      <img src="/brand/logo-h.png" alt="Undangan Beta" width={147} height={44} style={{ height: 44, width: 'auto' }} />
    </a>
  );
}
