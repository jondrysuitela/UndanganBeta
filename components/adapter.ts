'use client';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Invitation } from '@/lib/types';

type Wish = { nm: string; at: string; ct: string; msg: string; ts: number; ans?: { ev?: string[]; q?: { q: string; a: string }[] } };
type Photo = { k: string; uid: string; name: string; url: string; at: number };

/** Jembatan antara engine (JS biasa) dan Supabase. Dipasang sebagai window.RK_API. */
export function createApi(sb: SupabaseClient, inv: Invitation | null, mode: 'studio' | 'builder' | 'guest') {
  // Tamu memakai sesi anonim Supabase: setiap tamu punya id sendiri untuk jatah jepretan dan RSVP.
  const ready: Promise<string | null> = (async () => {
    const { data } = await sb.auth.getUser();
    if (data.user) return data.user.id;
    if (mode !== 'guest') return null;
    const { data: anon, error } = await sb.auth.signInAnonymously();
    if (error) {
      console.warn('Login anonim gagal. Aktifkan Anonymous Sign-ins di Supabase.', error.message);
      return null;
    }
    return anon.user?.id ?? null;
  })();

  // catat kunjungan sekali per perangkat (untuk statistik pengantin)
  if (mode === 'guest' && inv?.status === 'published') {
    ready.then(async (uid) => {
      if (!uid || uid === inv.owner) return;
      const g = (new URLSearchParams(location.search).get('g') || '').slice(0, 20) || null;
      await sb.from('opens').upsert({ invitation_id: inv.id, visitor: uid, guest_code: g }, { onConflict: 'invitation_id,visitor', ignoreDuplicates: true });
    }).catch(() => {});
  }

  const need = async () => {
    const uid = await ready;
    if (!uid) throw new Error('Sesi belum siap, muat ulang halaman');
    if (!inv) throw new Error('Undangan tidak ditemukan');
    return uid;
  };
  const rand = () => Math.random().toString(36).slice(2, 10);

  return {
    ready,
    async saveDraft(data: Record<string, unknown>) {
      await need();
      const { error } = await sb.from('invitations').update({ data }).eq('id', inv!.id);
      if (error) throw error;
    },
    async publish(data: Record<string, unknown>, reveal: Date | null) {
      await need();
      const { error } = await sb
        .from('invitations')
        .update({ data, status: 'published', reveal_at: reveal ? reveal.toISOString() : null })
        .eq('id', inv!.id);
      if (error) throw error;
    },
    async upload(file: Blob, ext: string) {
      const uid = await need();
      const safe = (ext || 'bin').replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
      const path = `${uid}/${Date.now()}-${rand()}.${safe}`;
      const { error } = await sb.storage.from('media').upload(path, file, {
        cacheControl: '31536000',
        contentType: file.type || undefined,
      });
      if (error) throw error;
      return sb.storage.from('media').getPublicUrl(path).data.publicUrl;
    },
    async addWish(w: Wish) {
      await need();
      const { data, error } = await sb
        .from('wishes')
        .insert({ invitation_id: inv!.id, name: w.nm, attend: w.at, people: w.ct || null, message: w.msg || null })
        .select('id')
        .single();
      if (error) throw error;
      const ans = w.ans || {};
      if ((ans.ev && ans.ev.length) || (ans.q && ans.q.length)) {
        // jawaban tambahan disimpan terpisah: hanya pengantin yang bisa membacanya
        await sb.from('rsvp_answers').insert({ wish_id: data.id, invitation_id: inv!.id, answers: ans });
      }
    },
    async listClaims() {
      if (!inv) return [];
      const uid = await ready;
      const { data, error } = await sb.from('gift_claims').select('item,claimer').eq('invitation_id', inv.id);
      if (error) throw error;
      return (data || []).map((c) => ({ item: c.item as string, mine: c.claimer === uid }));
    },
    async claimGift(item: string, name: string) {
      await need();
      const { data, error } = await sb.from('gift_claims').insert({ invitation_id: inv!.id, item }).select('id').single();
      if (error) throw new Error(error.code === '23505' ? 'Barang ini baru saja dipesan tamu lain' : error.message);
      await sb.from('gift_notes').insert({ claim_id: data.id, invitation_id: inv!.id, name: name.slice(0, 60) });
    },
    async unclaimGift(item: string) {
      const uid = await need();
      const { error } = await sb.from('gift_claims').delete().eq('invitation_id', inv!.id).eq('item', item).eq('claimer', uid);
      if (error) throw error;
    },
    async write(field: string, style: string, ctx: { a?: string; b?: string; cur?: string }) {
      if (mode !== 'builder') return null;
      const r = await fetch('/api/tulis', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ field, style, ...ctx }),
      });
      if (!r.ok) return null;
      return (await r.json()) as { text: string };
    },
    async listWishes(): Promise<Wish[]> {
      if (!inv) return [];
      const { data, error } = await sb
        .from('wishes')
        .select('name,attend,people,message,created_at')
        .eq('invitation_id', inv.id)
        .eq('hidden', false)
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data || []).map((r) => ({
        nm: r.name,
        at: r.attend,
        ct: r.people || '',
        msg: r.message || '',
        ts: Date.parse(r.created_at),
      }));
    },
    async addPhoto(blob: Blob, name: string) {
      const uid = await need();
      const path = `${inv!.id}/${uid}/${Date.now()}-${rand()}.jpg`;
      const up = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' });
      if (up.error) throw up.error;
      const { error } = await sb.from('photos').insert({ invitation_id: inv!.id, guest_name: name || 'Tamu', path });
      if (error) {
        await sb.storage.from('photos').remove([path]);
        throw new Error(/row-level|policy/i.test(error.message) ? 'Jatah jepretan habis atau kamera belum aktif' : error.message);
      }
    },
    async listPhotos(): Promise<Photo[]> {
      if (!inv) return [];
      await ready;
      const { data, error } = await sb
        .from('photos')
        .select('id,guest,guest_name,path,created_at')
        .eq('invitation_id', inv.id)
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) throw error;
      const rows = data || [];
      if (!rows.length) return [];
      const signed = await sb.storage.from('photos').createSignedUrls(rows.map((r) => r.path), 3600);
      const urls = new Map((signed.data || []).map((s) => [s.path, s.signedUrl]));
      return rows
        .map((r) => ({ k: r.id, uid: r.guest, name: r.guest_name, url: urls.get(r.path) || '', at: Date.parse(r.created_at) }))
        .filter((p) => p.url);
    },
    async setReveal(ts: number) {
      await need();
      const { error } = await sb.from('invitations').update({ reveal_at: new Date(ts).toISOString() }).eq('id', inv!.id);
      if (error) throw error;
    },
    async checkout(plan: string, promo?: string) {
      const r = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ invitationId: inv?.id, plan, promo: promo || '' }),
      });
      return r.json();
    },
    async promo(code: string, plan: string) {
      const r = await fetch('/api/promo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ invitationId: inv?.id, plan, code }),
      });
      return r.json() as Promise<{ ok: boolean; message: string }>;
    },
  };
}
