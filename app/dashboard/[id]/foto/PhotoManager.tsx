'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { zip } from 'fflate';
import { supabaseBrowser } from '@/lib/supabase/client';

type P = { id: string; guest: string; guest_name: string; path: string; hidden: boolean; created_at: string; url?: string };

const safe = (s: string) => s.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 40) || 'Tamu';
const tm = (t: string) => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function PhotoManager({ invId, slug, revealAt, plan }: { invId: string; slug: string; revealAt: string | null; plan: string }) {
  const sb = useMemo(() => supabaseBrowser(), []);
  const [list, setList] = useState<P[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [who, setWho] = useState('');
  const [show, setShow] = useState<'all' | 'on' | 'off'>('all');
  const [reveal, setReveal] = useState(revealAt);
  const [key, setKey] = useState('');
  const [zipMsg, setZipMsg] = useState('');
  const [view, setView] = useState<P | null>(null);
  const [msg, setMsg] = useState('');
  const [loaded, setLoaded] = useState(false);
  const urls = useRef(new Map<string, string>());
  const origin = typeof window !== 'undefined' ? location.origin : '';

  const load = useCallback(async () => {
    const [{ data }, k] = await Promise.all([
      sb.from('photos').select('id,guest,guest_name,path,hidden,created_at').eq('invitation_id', invId).order('created_at', { ascending: false }),
      sb.from('checkin_keys').select('key').eq('invitation_id', invId).maybeSingle(),
    ]);
    setKey(k.data?.key || '');
    const rows = (data || []) as P[];
    const need = rows.map((r) => r.path).filter((x) => !urls.current.has(x));
    for (let i = 0; i < need.length; i += 100) {
      const { data: sg } = await sb.storage.from('photos').createSignedUrls(need.slice(i, i + 100), 3600 * 6);
      (sg || []).forEach((x) => x.signedUrl && x.path && urls.current.set(x.path, x.signedUrl));
    }
    setList(rows.map((r) => ({ ...r, url: urls.current.get(r.path) })));
    setLoaded(true);
  }, [sb, invId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 2600); };
  const guests = useMemo(() => {
    const m = new Map<string, { name: string; n: number }>();
    list.forEach((p) => { const g = m.get(p.guest) || { name: p.guest_name, n: 0 }; g.n++; m.set(p.guest, g); });
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [list]);
  const shown = list.filter((p) => (!who || p.guest === who) && (show === 'all' || (show === 'on' ? !p.hidden : p.hidden)));
  const hiddenN = list.filter((p) => p.hidden).length;
  const open = !reveal || new Date(reveal).getTime() <= Date.now();

  async function setHidden(ids: string[], hidden: boolean) {
    if (!ids.length) return;
    const { error } = await sb.from('photos').update({ hidden }).in('id', ids);
    if (error) return flash(error.message);
    setList((l) => l.map((p) => (ids.includes(p.id) ? { ...p, hidden } : p)));
    setSel(new Set());
    flash(hidden ? `${ids.length} foto disembunyikan` : `${ids.length} foto ditampilkan`);
  }
  async function remove(ids: string[]) {
    if (!ids.length || !confirm(`Hapus ${ids.length} foto selamanya? Tidak bisa dikembalikan. Kalau cuma ingin menutupnya dari tamu, pakai "Sembunyikan".`)) return;
    const paths = list.filter((p) => ids.includes(p.id)).map((p) => p.path);
    const st = await sb.storage.from('photos').remove(paths);
    if (st.error) return flash(st.error.message);
    await sb.from('photos').delete().in('id', ids);
    setList((l) => l.filter((p) => !ids.includes(p.id)));
    setSel(new Set());
    setView(null);
    flash(`${ids.length} foto dihapus`);
  }
  async function openNow() {
    if (!confirm('Buka semua foto (yang tidak disembunyikan) untuk tamu sekarang?')) return;
    const now = new Date().toISOString();
    const { error } = await sb.from('invitations').update({ reveal_at: now }).eq('id', invId);
    if (error) return flash(error.message);
    setReveal(now);
    flash('Galeri foto terbuka untuk tamu');
  }
  async function makeKey() {
    const { error } = await sb.from('checkin_keys').upsert({ invitation_id: invId, key: crypto.randomUUID().replace(/-/g, '') });
    if (error) return flash(error.message);
    load();
  }

  async function download(items: P[]) {
    if (!items.length) return;
    const files: Record<string, Uint8Array> = {};
    const used = new Set<string>();
    let done = 0, failed = 0;
    setZipMsg(`Mengunduh 0 dari ${items.length}…`);
    const ordered = [...items].sort((a, b) => a.created_at.localeCompare(b.created_at));
    const queue = [...ordered];
    const counter = new Map<string, number>();
    const names = new Map(ordered.map((p) => {
      const g = safe(p.guest_name);
      const n = (counter.get(p.guest + g) || 0) + 1;
      counter.set(p.guest + g, n);
      let base = `${g}/${g} ${String(n).padStart(2, '0')}.jpg`;
      while (used.has(base)) base = base.replace(/\.jpg$/, ' b.jpg');
      used.add(base);
      return [p.id, base];
    }));
    // ambil URL baru supaya tidak kedaluwarsa di tengah unduhan
    const signed = new Map<string, string>();
    for (let i = 0; i < ordered.length; i += 100) {
      const { data } = await sb.storage.from('photos').createSignedUrls(ordered.slice(i, i + 100).map((p) => p.path), 3600);
      (data || []).forEach((x) => x.signedUrl && signed.set(x.path!, x.signedUrl));
    }
    const worker = async () => {
      for (let p = queue.shift(); p; p = queue.shift()) {
        try {
          const r = await fetch(signed.get(p.path) || p.url || '');
          if (!r.ok) throw new Error();
          files[names.get(p.id)!] = new Uint8Array(await r.arrayBuffer());
        } catch { failed++; }
        done++;
        setZipMsg(`Mengunduh ${done} dari ${items.length}…`);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    setZipMsg('Menyusun ZIP…');
    zip(files, { level: 0 }, (err, data) => {
      if (err) return setZipMsg('Gagal membuat ZIP: ' + err.message);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([data as BlobPart], { type: 'application/zip' }));
      a.download = `Foto tamu ${slug}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      setZipMsg(failed ? `Selesai, ${failed} foto gagal diunduh. Coba lagi untuk sisanya.` : `Selesai: ${items.length} foto`);
    });
  }

  const wall = key ? `${origin}/${slug}/layar?k=${key}` : '';
  const ids = [...sel];

  return (
    <>
      {plan === 'lembar' && <p className="card2">Kamera tamu termasuk paket Premium. Foto akan muncul di sini setelah paket aktif dan tamu mulai memotret.</p>}
      <div className="stats">
        <div className="stat"><b>{list.length}</b><span>foto · {guests.length} fotografer</span></div>
        <div className="stat"><b>{hiddenN}</b><span>disembunyikan</span></div>
        <div className="stat">
          <b style={{ fontSize: 20, lineHeight: 1.3 }}>{open ? 'Terbuka' : 'Masih tertutup'}</b>
          <span>{open ? 'tamu bisa melihat galeri' : `dibuka ${tm(reveal!)}`}</span>
          {!open && <div><button className="btn fill" style={{ minHeight: 34, marginTop: 8 }} onClick={openNow}>Buka sekarang</button></div>}
        </div>
      </div>
      {msg && <p className="card2" role="status">{msg}</p>}

      <div className="card2">
        <b>Layar foto langsung</b>
        <p className="muted" style={{ margin: '4px 0 10px' }}>
          Buka di laptop yang tersambung ke proyektor atau TV di lokasi acara. Foto baru dari tamu muncul dalam hitungan detik, lengkap dengan QR
          untuk ikut memotret. Layar ini menampilkan foto meski galeri belum dibuka untuk tamu. Foto yang Anda sembunyikan tidak tampil.
          Link ini sama dengan link penerima tamu, jadi bagikan hanya ke petugas acara.
        </p>
        {wall ? (
          <div className="row2">
            <input readOnly value={wall} className="grow" onFocus={(e) => e.currentTarget.select()} />
            <a className="btn fill" href={wall} target="_blank" rel="noopener">Buka layar</a>
          </div>
        ) : <button className="btn fill" onClick={makeKey}>Buat link layar</button>}
      </div>

      <div className="card2">
        <div className="row2" style={{ marginBottom: 12 }}>
          <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Fotografer">
            <option value="">Semua fotografer</option>
            {guests.map(([id, g]) => <option key={id} value={id}>{g.name} ({g.n})</option>)}
          </select>
          <select value={show} onChange={(e) => setShow(e.target.value as typeof show)} aria-label="Tampilan">
            <option value="all">Semua</option><option value="on">Yang tampil</option><option value="off">Yang disembunyikan</option>
          </select>
          <button className="btn" onClick={() => setSel(sel.size === shown.length ? new Set() : new Set(shown.map((p) => p.id)))} disabled={!shown.length}>
            {sel.size && sel.size === shown.length ? 'Batal pilih' : 'Pilih semua'}
          </button>
          <button className="btn fill" onClick={() => download(sel.size ? list.filter((p) => sel.has(p.id)) : shown)} disabled={!shown.length || zipMsg.startsWith('Mengunduh') || zipMsg.startsWith('Menyusun')}>
            {sel.size ? `Unduh ${sel.size} (ZIP)` : `Unduh ${shown.length} (ZIP)`}
          </button>
          {sel.size > 0 && (
            <>
              <button className="btn" onClick={() => setHidden(ids, true)}>Sembunyikan</button>
              <button className="btn" onClick={() => setHidden(ids, false)}>Tampilkan</button>
              <button className="btn" onClick={() => remove(ids)}>Hapus</button>
            </>
          )}
        </div>
        {zipMsg && <p className="muted" role="status" style={{ marginBottom: 10 }}>{zipMsg}</p>}
        {!loaded ? <p className="muted">Memuat…</p> : !shown.length ? (
          <p className="muted">{list.length ? 'Tidak ada foto di filter ini.' : 'Belum ada foto. Begitu tamu memotret lewat kamera di undangan, fotonya muncul di sini.'}</p>
        ) : (
          <div className="pgrid">
            {shown.map((p) => (
              <figure key={p.id} className={(p.hidden ? 'off ' : '') + (sel.has(p.id) ? 'sel' : '')}>
                <button className="ph" onClick={() => setView(p)} aria-label={`Lihat foto ${p.guest_name}`}>
                  {p.url ? <img src={p.url} alt="" loading="lazy" /> : null}
                </button>
                <label className="ck"><input type="checkbox" checked={sel.has(p.id)} onChange={() => { const s = new Set(sel); if (s.has(p.id)) s.delete(p.id); else s.add(p.id); setSel(s); }} aria-label="Pilih" /></label>
                {p.hidden && <span className="tag">Disembunyikan</span>}
                <figcaption><b>{p.guest_name}</b><span>{tm(p.created_at)}</span></figcaption>
              </figure>
            ))}
          </div>
        )}
      </div>

      {view && (
        <div className="tkt" role="dialog" aria-modal="true" aria-label="Foto" onClick={(e) => e.target === e.currentTarget && setView(null)}>
          <div style={{ maxWidth: 720 }}>
            {view.url && <img src={view.url} alt={`Foto oleh ${view.guest_name}`} style={{ imageRendering: 'auto', borderRadius: 10 }} />}
            <h3>{view.guest_name}</h3>
            <p>{tm(view.created_at)}{view.hidden ? ' · disembunyikan' : ''}</p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button onClick={() => { setHidden([view.id], !view.hidden); setView(null); }}>{view.hidden ? 'Tampilkan' : 'Sembunyikan'}</button>
              <button onClick={() => remove([view.id])}>Hapus</button>
              <button onClick={() => setView(null)}>Tutup</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
