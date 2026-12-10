'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';

type R = { id: string; name: string; phone: string | null; bank: string | null; code: string };

export default function ResellerForm({ initial, bankOnly }: { initial?: R; bankOnly?: boolean }) {
  const router = useRouter();
  const [f, setF] = useState({ name: initial?.name || '', phone: initial?.phone || '', bank: initial?.bank || '', code: initial?.code || '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: k === 'code' ? e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16) : e.target.value });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(''); setOk('');
    if (!bankOnly) {
      if (f.name.trim().length < 2) return setErr('Isi nama lengkap.');
      if (!/^[A-Z0-9]{4,16}$/.test(f.code)) return setErr('Kode 4–16 huruf atau angka, tanpa spasi. Contoh: RINA10');
    }
    setBusy(true);
    const sb = supabaseBrowser();
    const row = { name: f.name.trim(), phone: f.phone.trim() || null, bank: f.bank.trim() || null, code: f.code };
    const { error } = initial ? await sb.from('resellers').update(bankOnly ? { bank: row.bank, phone: row.phone } : row).eq('id', initial.id) : await sb.from('resellers').insert(row);
    setBusy(false);
    if (error) return setErr(error.code === '23505' ? 'Kode itu sudah dipakai, pilih yang lain.' : error.message);
    setOk('Tersimpan');
    router.refresh();
  }

  return (
    <form onSubmit={save} style={{ display: 'grid', gap: 10, marginTop: 10 }}>
      {!bankOnly && (
        <>
          <label>Nama lengkap<input value={f.name} onChange={set('name')} maxLength={60} autoComplete="name" /></label>
          <label>Kode yang diinginkan<input value={f.code} onChange={set('code')} placeholder="RINA10" autoCapitalize="characters" /></label>
        </>
      )}
      <label>Nomor WhatsApp<input value={f.phone} onChange={set('phone')} maxLength={20} inputMode="tel" autoComplete="tel" /></label>
      <label>Rekening atau e-wallet untuk komisi<input value={f.bank} onChange={set('bank')} maxLength={80} placeholder="BCA 1234567890 a.n. Rina Wulandari" /></label>
      <div className="row2">
        <button className="btn fill" disabled={busy}>{busy ? 'Menyimpan…' : initial ? 'Simpan' : 'Daftar jadi reseller'}</button>
        {ok && <span className="ok">{ok}</span>}
      </div>
      {err && <p className="err">{err}</p>}
    </form>
  );
}
