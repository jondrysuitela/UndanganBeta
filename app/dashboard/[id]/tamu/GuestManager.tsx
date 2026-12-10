'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { supabaseBrowser } from '@/lib/supabase/client';
import { qrText } from '@/lib/qr';

type Guest = { id: string; code: string; name: string; grp: string | null; seats: number; phone: string | null; created_at: string };
type Checkin = { id: string; guest_id: string | null; walkin_name: string | null; people: number; created_at: string };
type Open = { guest_code: string | null; created_at: string };
type Wish = { name: string; attend: string; people: string | null; message: string | null; created_at: string };
type Usher = { uid: string; name: string | null; created_at: string };

const num = (s: string | null) => Math.max(1, parseInt(String(s || '1').replace(/\D/g, '') || '1', 10) || 1);
const fmt = (t: string) => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const waPhone = (p: string | null) => {
  const d = (p || '').replace(/\D/g, '');
  if (!d) return '';
  return d.startsWith('0') ? '62' + d.slice(1) : d;
};

export default function GuestManager({ invId, slug, waTpl }: { invId: string; slug: string; waTpl: string }) {
  const sb = useMemo(() => supabaseBrowser(), []);
  const [tab, setTab] = useState<'tamu' | 'penerima' | 'rsvp'>('tamu');
  const [guests, setGuests] = useState<Guest[]>([]);
  const [checks, setChecks] = useState<Checkin[]>([]);
  const [opens, setOpens] = useState<Open[]>([]);
  const [wishes, setWishes] = useState<Wish[]>([]);
  const [ushers, setUshers] = useState<Usher[]>([]);
  const [key, setKey] = useState('');
  const [bulk, setBulk] = useState('');
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const origin = typeof window !== 'undefined' ? location.origin : '';

  const load = useCallback(async () => {
    const [g, c, o, w, u, k] = await Promise.all([
      sb.from('guests').select('*').eq('invitation_id', invId).order('created_at'),
      sb.from('checkins').select('*').eq('invitation_id', invId).order('created_at', { ascending: false }),
      sb.from('opens').select('guest_code,created_at').eq('invitation_id', invId),
      sb.from('wishes').select('name,attend,people,message,created_at').eq('invitation_id', invId).order('created_at', { ascending: false }),
      sb.from('ushers').select('uid,name,created_at').eq('invitation_id', invId),
      sb.from('checkin_keys').select('key').eq('invitation_id', invId).maybeSingle(),
    ]);
    setGuests((g.data || []) as Guest[]);
    setChecks((c.data || []) as Checkin[]);
    setOpens((o.data || []) as Open[]);
    setWishes((w.data || []) as Wish[]);
    setUshers((u.data || []) as Usher[]);
    setKey(k.data?.key || '');
  }, [sb, invId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [load]);

  const flash = (m: string) => {
    setMsg(m);
    setTimeout(() => setMsg(''), 2500);
  };
  const link = (g: Guest) => `${origin}/${slug}?to=${encodeURIComponent(g.name)}&g=${g.code}`;
  const text = (g: Guest) => {
    const l = link(g);
    return waTpl
      ? waTpl.replaceAll('{nama}', g.name).replaceAll('{link}', l)
      : `Kepada Yth. ${g.name},\n\nTanpa mengurangi rasa hormat, kami mengundang Anda ke acara pernikahan kami. Info lengkap dan QR masuk ada di tautan berikut:\n${l}\n\nMerupakan suatu kehormatan bila Anda berkenan hadir.`;
  };

  const opened = useMemo(() => new Set(opens.map((o) => o.guest_code).filter(Boolean)), [opens]);
  const checked = useMemo(() => new Map(checks.filter((c) => c.guest_id).map((c) => [c.guest_id!, c])), [checks]);
  const rsvp = useMemo(() => {
    const r = { hadir: 0, orang: 0, tidak: 0, belum: 0 };
    wishes.forEach((w) => {
      if (w.attend === 'Hadir') { r.hadir++; r.orang += num(w.people); }
      else if (w.attend === 'Tidak hadir') r.tidak++;
      else r.belum++;
    });
    return r;
  }, [wishes]);
  const seats = guests.reduce((a, g) => a + g.seats, 0);
  const arrived = checks.reduce((a, c) => a + c.people, 0);
  const pct = (a: number, b: number) => (b ? Math.min(100, Math.round((a / b) * 100)) : 0);

  async function addBulk() {
    const rows = bulk
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const [name, grp, s, phone] = l.split(/[;\t]/).map((x) => x?.trim());
        return { invitation_id: invId, name: name.slice(0, 60), grp: grp ? grp.slice(0, 30) : null, seats: Math.min(20, Math.max(1, parseInt(s || '2', 10) || 2)), phone: phone ? phone.slice(0, 20) : null };
      });
    if (!rows.length) return;
    setBusy(true);
    const { error } = await sb.from('guests').insert(rows);
    setBusy(false);
    if (error) return flash('Gagal menambah: ' + error.message);
    setBulk('');
    flash(`${rows.length} tamu ditambahkan`);
    load();
  }
  async function del(g: Guest) {
    if (!confirm(`Hapus ${g.name} dari daftar tamu? Link undangannya tetap bisa dibuka, tapi QR-nya tidak lagi dikenali.`)) return;
    await sb.from('guests').delete().eq('id', g.id);
    load();
  }
  async function toggleCheck(g: Guest) {
    const c = checked.get(g.id);
    if (c) await sb.from('checkins').delete().eq('id', c.id);
    else await sb.from('checkins').insert({ invitation_id: invId, guest_id: g.id, people: g.seats });
    load();
  }
  async function copy(t: string, m = 'Tersalin') {
    try { await navigator.clipboard.writeText(t); flash(m); } catch { prompt('Salin manual:', t); }
  }
  async function downloadQR(g: Guest) {
    const url = await QRCode.toDataURL(qrText(g.code), { width: 720, margin: 2 });
    const a = document.createElement('a');
    a.href = url;
    a.download = `QR ${g.name.replace(/[^\p{L}\p{N} ._-]/gu, '')}.png`;
    a.click();
  }
  async function makeKey(rotate: boolean) {
    if (rotate && !confirm('Buat link baru? Semua HP penerima tamu yang memakai link lama akan berhenti bisa memindai.')) return;
    const nk = crypto.randomUUID().replace(/-/g, '');
    const { error } = await sb.from('checkin_keys').upsert({ invitation_id: invId, key: nk });
    if (error) return flash(error.message);
    load();
  }
  function exportCSV() {
    const esc = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`;
    const lines = [['Nama', 'Grup', 'Kursi', 'No HP', 'Link', 'Dibuka', 'Hadir', 'Jumlah datang', 'Jam datang'].map(esc).join(',')];
    guests.forEach((g) => {
      const c = checked.get(g.id);
      lines.push([g.name, g.grp, g.seats, g.phone, link(g), opened.has(g.code) ? 'Ya' : '', c ? 'Ya' : '', c?.people ?? '', c ? fmt(c.created_at) : ''].map(esc).join(','));
    });
    checks.filter((c) => c.walkin_name).forEach((c) => lines.push([c.walkin_name, 'Tanpa undangan', '', '', '', '', 'Ya', c.people, fmt(c.created_at)].map(esc).join(',')));
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Tamu ${slug}.csv`;
    a.click();
  }

  const shown = guests.filter((g) => !q || (g.name + ' ' + (g.grp || '')).toLowerCase().includes(q.toLowerCase()));
  const scanURL = key ? `${origin}/${slug}/scan?k=${key}` : '';

  return (
    <>
      <div className="stats">
        <div className="stat"><b>{guests.length}</b><span>tamu terdaftar · {seats} kursi</span></div>
        <div className="stat"><b>{opens.length}</b><span>perangkat membuka · {opened.size} dari daftar</span><div className="bar"><i style={{ width: pct(opened.size, guests.length) + '%' }} /></div></div>
        <div className="stat"><b>{rsvp.hadir}</b><span>RSVP hadir · ±{rsvp.orang} orang</span></div>
        <div className="stat"><b>{rsvp.tidak}<small className="muted"> / {rsvp.belum}</small></b><span>tidak hadir / belum pasti</span></div>
        <div className="stat"><b>{arrived}</b><span>orang sudah datang · {checks.length} check-in</span><div className="bar"><i style={{ width: pct(arrived, seats) + '%' }} /></div></div>
      </div>
      {msg && <p className="card2" role="status">{msg}</p>}
      <div className="tabs">
        {(['tamu', 'penerima', 'rsvp'] as const).map((t) => (
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
            {t === 'tamu' ? 'Daftar tamu' : t === 'penerima' ? 'Penerima tamu' : `RSVP & ucapan (${wishes.length})`}
          </button>
        ))}
      </div>

      {tab === 'tamu' && (
        <>
          <div className="card2">
            <b>Tambah tamu</b>
            <p className="muted" style={{ margin: '4px 0 10px' }}>
              Satu tamu per baris. Bisa ditambah grup, jumlah kursi, dan nomor WhatsApp dipisah titik koma, misalnya{' '}
              <code>Budi Santoso; Keluarga; 2; 0812xxxx</code>. Bisa juga tempel langsung dari Excel.
            </p>
            <textarea value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'Budi Santoso; Kantor; 2\nIbu Ratna; Keluarga; 4; 081234567890'} />
            <div className="row2" style={{ marginTop: 10 }}>
              <button className="btn fill" disabled={busy || !bulk.trim()} onClick={addBulk}>{busy ? 'Menyimpan…' : 'Tambahkan'}</button>
              <button className="btn" onClick={exportCSV} disabled={!guests.length}>Unduh CSV</button>
            </div>
          </div>
          <div className="card2">
            <div className="row2" style={{ marginBottom: 10 }}>
              <input placeholder="Cari nama atau grup" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 320 }} />
              <span className="muted">{shown.length} tamu</span>
            </div>
            {!guests.length ? (
              <p className="muted">Belum ada tamu. Setiap tamu yang ditambahkan dapat link undangan dengan namanya sendiri dan QR masuk.</p>
            ) : (
              <div className="tbl">
                <table>
                  <thead><tr><th>Nama</th><th>Kursi</th><th>Status</th><th>Kirim</th></tr></thead>
                  <tbody>
                    {shown.map((g) => {
                      const c = checked.get(g.id);
                      const ph = waPhone(g.phone);
                      return (
                        <tr key={g.id}>
                          <td><b>{g.name}</b>{g.grp && <div className="muted">{g.grp}</div>}</td>
                          <td>{g.seats}</td>
                          <td>
                            {c ? <span className="ok">Datang {new Date(c.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span>
                              : opened.has(g.code) ? <span>Sudah dibuka</span> : <span className="muted">Belum dibuka</span>}
                          </td>
                          <td>
                            <div className="acts2">
                              <a className="btn fill" target="_blank" rel="noopener" href={`https://wa.me/${ph}?text=${encodeURIComponent(text(g))}`}>WhatsApp</a>
                              <button className="btn" onClick={() => copy(link(g), 'Link tersalin')}>Salin link</button>
                              <button className="btn" onClick={() => downloadQR(g)}>QR</button>
                              <button className="btn" onClick={() => toggleCheck(g)}>{c ? 'Batal hadir' : 'Tandai hadir'}</button>
                              <button className="btn" onClick={() => del(g)} aria-label={`Hapus ${g.name}`}>Hapus</button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {tab === 'penerima' && (
        <div className="card2">
          <b>Link untuk penerima tamu</b>
          <p className="muted" style={{ margin: '4px 0 12px' }}>
            Buka link ini di HP penerima tamu di meja depan. HP itu bisa memindai QR tamu, mencari nama, dan mencatat tamu tanpa undangan.
            Jangan sebar ke grup umum: siapa pun yang memegang link ini bisa melihat daftar tamu.
          </p>
          {key ? (
            <>
              <input readOnly value={scanURL} onFocus={(e) => e.currentTarget.select()} />
              <div className="row2" style={{ marginTop: 10 }}>
                <button className="btn fill" onClick={() => copy(scanURL, 'Link penerima tamu tersalin')}>Salin link</button>
                <a className="btn" href={scanURL} target="_blank" rel="noopener">Buka</a>
                <button className="btn" onClick={() => makeKey(true)}>Ganti link</button>
              </div>
            </>
          ) : (
            <button className="btn fill" onClick={() => makeKey(false)}>Buat link penerima tamu</button>
          )}
          <h3 style={{ margin: '22px 0 8px', fontSize: 18 }}>HP yang terhubung ({ushers.length})</h3>
          {ushers.map((u) => (
            <div key={u.uid} className="row2" style={{ justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
              <span>{u.name || 'Penerima tamu'} <span className="muted">· sejak {fmt(u.created_at)}</span></span>
              <button className="btn" style={{ minHeight: 34 }} onClick={async () => { await sb.from('ushers').delete().eq('invitation_id', invId).eq('uid', u.uid); load(); }}>Putuskan</button>
            </div>
          ))}
          {checks.some((c) => c.walkin_name) && (
            <>
              <h3 style={{ margin: '22px 0 8px', fontSize: 18 }}>Tamu tanpa undangan</h3>
              {checks.filter((c) => c.walkin_name).map((c) => (
                <div key={c.id} className="muted">{c.walkin_name} · {c.people} orang · {fmt(c.created_at)}</div>
              ))}
            </>
          )}
        </div>
      )}

      {tab === 'rsvp' && (
        <div className="card2">
          {!wishes.length ? <p className="muted">Belum ada RSVP.</p> : (
            <div className="tbl">
              <table>
                <thead><tr><th>Nama</th><th>Kehadiran</th><th>Jumlah</th><th>Ucapan</th><th>Waktu</th></tr></thead>
                <tbody>
                  {wishes.map((w, i) => (
                    <tr key={i}><td><b>{w.name}</b></td><td>{w.attend}</td><td>{w.attend === 'Hadir' ? num(w.people) : '–'}</td><td>{w.message}</td><td className="muted">{fmt(w.created_at)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </>
  );
}
