'use client';
/** Tombol kirim form yang minta konfirmasi dulu. */
export default function Confirm({ msg, children, className = 'btn' }: { msg: string; children: React.ReactNode; className?: string }) {
  return (
    <button className={className} style={{ minHeight: 34 }} onClick={(e) => { if (!confirm(msg)) e.preventDefault(); }}>
      {children}
    </button>
  );
}
