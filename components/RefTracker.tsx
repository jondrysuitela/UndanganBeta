'use client';
import { useEffect } from 'react';

/** Simpan kode reseller dari ?ref=KODE selama 30 hari, dipakai otomatis saat pembayaran. */
export default function RefTracker() {
  useEffect(() => {
    const r = (new URLSearchParams(location.search).get('ref') || '').toUpperCase();
    if (/^[A-Z0-9]{4,16}$/.test(r)) document.cookie = `rk_ref=${r}; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
  }, []);
  return null;
}
