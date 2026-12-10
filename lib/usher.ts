'use client';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Masuk sebagai perangkat acara (penerima tamu / layar foto) memakai kunci dari link ?k=. */
export async function joinAsUsher(sb: SupabaseClient, invId: string, name: string | null): Promise<'ok' | 'nokey' | 'denied'> {
  const LSK = 'rk_usher_' + invId;
  const k = new URLSearchParams(location.search).get('k') || localStorage.getItem(LSK) || '';
  let { data: u } = await sb.auth.getUser();
  if (!u.user) {
    const r = await sb.auth.signInAnonymously();
    if (r.error || !r.data.user) return 'denied';
    u = { user: r.data.user };
  }
  if (!k) {
    // pengantin yang sedang login boleh langsung
    const own = await sb.from('checkin_keys').select('key').eq('invitation_id', invId).maybeSingle();
    if (own.data) return 'ok';
    const inv = await sb.from('invitations').select('owner').eq('id', invId).maybeSingle();
    return inv.data?.owner === u.user!.id ? 'ok' : 'nokey';
  }
  const { error } = await sb.from('ushers').upsert({ invitation_id: invId, uid: u.user!.id, key: k, name }, { onConflict: 'invitation_id,uid' });
  if (error) return 'denied';
  localStorage.setItem(LSK, k);
  return 'ok';
}
