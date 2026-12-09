'use client';
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { RESERVED, SLUG_RE } from '@/lib/types';

const slugify = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, '-').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

export default function NewInvite({ theme, first }: { theme: string; first: boolean }) {
  const [open, setOpen] = useState(first || !!theme);
  const [slug, setSlug] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const s = slugify(slug);
    if (!SLUG_RE.test(s)) return setErr('Gunakan 3–40 huruf kecil, angka, atau tanda hubung.');
    if (RESERVED.includes(s)) return setErr('Alamat itu dipakai sistem, pilih yang lain.');
    setBusy(true);
    const sb = supabaseBrowser();
    const { data: u } = await sb.auth.getUser();
    const { data, error } = await sb
      .from('invitations')
      .insert({ owner: u.user?.id, slug: s, data: theme ? { theme } : {} })
      .select('id')
      .single();
    setBusy(false);
    if (error) return setErr(error.code === '23505' ? 'Alamat sudah dipakai pasangan lain.' : error.message);
    location.href = `/buat/${data.id}`;
  }

  if (!open)
    return (
      <p style={{ margin: '8px 0 24px' }}>
        <button className="btn fill" onClick={() => setOpen(true)}>Buat undangan baru</button>
      </p>
    );
  return (
    <form onSubmit={create} className="card2" style={{ marginTop: 16 }}>
      <b>Buat undangan baru</b>
      <p className="muted" style={{ margin: '4px 0 12px' }}>
        Pilih alamat undangan. Contoh: <code>raka-nadia</code> menjadi {typeof location !== 'undefined' ? location.host : 'rangkai.id'}/raka-nadia
      </p>
      <div className="row2">
        <input className="grow" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="raka-nadia" aria-label="Alamat undangan" maxLength={40} />
        <button className="btn fill" disabled={busy}>{busy ? 'Membuat…' : 'Buat'}</button>
      </div>
      {slug && <p className="muted">Alamat: /{slugify(slug) || '…'}</p>}
      {err && <p className="err">{err}</p>}
    </form>
  );
}
