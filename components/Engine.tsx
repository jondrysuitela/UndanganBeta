'use client';
import { useEffect, useRef } from 'react';
import { SHELL } from '@/lib/shell';
import { supabaseBrowser } from '@/lib/supabase/client';
import { createApi } from './adapter';
import type { Invitation } from '@/lib/types';

type Props = {
  mode: 'studio' | 'builder' | 'guest';
  inv?: Invitation | null;
  isOwner?: boolean;
  startHash?: string;
};

declare global {
  interface Window {
    RK_BOOT?: unknown;
    RK_API?: unknown;
    __rkLoaded?: boolean;
  }
}

const ENGINE_VERSION = '7';

/**
 * Memasang tampilan Rangkai (landing, builder, undangan, kamera) lalu menjalankan engine.
 * Engine adalah JS biasa di /public/rangkai/engine.js, dijalankan sekali per muatan halaman.
 */
export default function Engine({ mode, inv = null, isOwner = false, startHash }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.__rkLoaded) return; // cegah jalan dua kali (StrictMode / navigasi)
    window.__rkLoaded = true;
    if (startHash && (!location.hash || location.hash === '#home')) history.replaceState(null, '', '#' + startHash);
    // beranda lama diganti landing baru di "/"
    if (startHash) addEventListener('hashchange', () => { if (!location.hash || location.hash === '#home') location.href = '/'; });
    window.RK_BOOT = {
      mode,
      inv: inv ? { id: inv.id, slug: inv.slug, plan: inv.plan, status: inv.status, reveal_at: inv.reveal_at } : null,
      data: inv?.data && Object.keys(inv.data).length ? inv.data : null,
      isOwner,
      tiles: process.env.NEXT_PUBLIC_MAP_TILE_URL || null,
    };
    window.RK_API = mode === 'studio' ? null : createApi(supabaseBrowser(), inv, mode);
    const s = document.createElement('script');
    s.src = `/rangkai/engine.js?v=${ENGINE_VERSION}`;
    s.async = false;
    document.body.appendChild(s);
    return () => {
      // engine memasang listener global; muat ulang penuh saat pindah halaman
    };
  }, [mode, inv, isOwner, startHash]);
  return <div ref={ref} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: SHELL }} />;
}
