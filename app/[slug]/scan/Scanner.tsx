'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { supabaseBrowser } from '@/lib/supabase/client';
import { parseQR } from '@/lib/qr';

type Guest = { id: string; code: string; name: string; grp: string | null; seats: number };
type Checkin = { id: string; guest_id: string | null; walkin_name: string | null; people: number; created_at: string };
type Hit = { kind: 'ok' | 'again' | 'unknown'; guest?: Guest; at?: string; raw?: string };

declare global {
  interface Window { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> } }
}

const time = (t: string) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

export default function Scanner({ invId, title }: { invId: string; title: string }) {
  const sb = useMemo(() => supabaseBrowser(), []);
  const [state, setState] = useState<'loading' | 'nokey' | 'denied' | 'ready'>('loading');
  const [guests, setGuests] = useState<Guest[]>([]);
  const [checks, setChecks] = useState<Checkin[]>([]);
  const [hit, setHit] = useState<Hit | null>(null);
  const [people, setPeople] = useState(1);
  const [cam, setCam] = useState(false);
  const [camErr, setCamErr] = useState('');
  const [q, setQ] = useState('');
  const [walk, setWalk] = useState({ name: '', people: 1 });
  const [msg, setMsg] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const last = useRef({ code: '', t: 0 });
  const guestsRef = useRef<Guest[]>([]);
  const checksRef = useRef<Checkin[]>([]);
  guestsRef.current = guests;
  checksRef.current = checks;

  const load = useCallback(async () => {
    const [g, c] = await Promise.all([
      sb.from('guests').select('id,code,name,grp,seats').eq('invitation_id', invId).order('name'),
      sb.from('checkins').select('*').eq('invitation_id', invId).order('created_at', { ascending: false }),
    ]);
    if (g.error || c.error) return;
    setGuests((g.data || []) as Guest[]);
    setChecks((c.data || []) as Checkin[]);
  }, [sb, invId]);

  // masuk sebagai penerima tamu memakai kunci dari link
  useEffect(() => {
    (async () => {
      const LSK = 'rk_usher_' + invId;
      const k = new URLSearchParams(location.search).get('k') || localStorage.getItem(LSK) || '';
      let { data: u } = await sb.auth.getUser();
      if (!u.user) {
        const r = await sb.auth.signInAnonymously();
        if (r.error) return setState('denied');
        u = { user: r.data.user! };
      }
      if (!k) {
        // pengantin yang sedang login tetap boleh memindai
        const own = await sb.from('checkin_keys').select('key').eq('invitation_id', invId).maybeSingle();
        if (own.error || !own.data) return setState(u.user?.is_anonymous ? 'nokey' : 'nokey');
      } else {
        const name = localStorage.getItem('rk_usher_name') || null;
        const { error } = await sb.from('ushers').upsert({ invitation_id: invId, uid: u.user!.id, key: k, name }, { onConflict: 'invitation_id,uid' });
        if (error) return setState('denied');
        localStorage.setItem(LSK, k);
      }
      await load();
      setState('ready');
    })();
  }, [sb, invId, load]);

  useEffect(() => {
    if (state !== 'ready') return;
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [state, load]);

  const found = useCallback((raw: string) => {
    const code = parseQR(raw);
    const now = Date.now();
    if (code && last.current.code === code && now - last.current.t < 4000) return;
    last.current = { code: code || raw, t: now };
    const g = code ? guestsRef.current.find((x) => x.code === code) : undefined;
    navigator.vibrate?.(g ? 60 : [40, 60, 40]);
    if (!g) return setHit({ kind: 'unknown', raw });
    const c = checksRef.current.find((x) => x.guest_id === g.id);
    setPeople(g.seats);
    setHit(c ? { kind: 'again', guest: g, at: c.created_at } : { kind: 'ok', guest: g });
  }, []);

  async function startCam() {
    setCamErr('');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      stream.current = s;
      setCam(true);
      requestAnimationFrame(() => {
        if (video.current) { video.current.srcObject = s; video.current.play(); }
      });
    } catch {
      setCamErr('Kamera tidak bisa dibuka. Izinkan akses kamera di pengaturan browser, atau cari nama tamu di bawah.');
    }
  }
  function stopCam() {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setCam(false);
  }
  useEffect(() => () => stopCam(), []);

  // pindai terus selama kamera menyala
  useEffect(() => {
    if (!cam) return;
    let alive = true;
    const det = window.BarcodeDetector ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
    const cv = document.createElement('canvas');
    const ctx = cv.getContext('2d', { willReadFrequently: true })!;
    const tick = async () => {
      if (!alive) return;
      const v = video.current;
      if (v && v.readyState >= 2) {
        try {
          if (det) {
            const r = await det.detect(v);
            if (r[0]) found(r[0].rawValue);
          } else {
            const w = 480, h = Math.round((v.videoHeight / v.videoWidth) * w) || 480;
            cv.width = w; cv.height = h;
            ctx.drawImage(v, 0, 0, w, h);
            const r = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
            if (r) found(r.data);
          }
        } catch { /* bingkai berikutnya */ }
      }
      setTimeout(tick, 220);
    };
    tick();
    return () => { alive = false; };
  }, [cam, found]);

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 2500); };
  async function checkIn(g: Guest, n: number) {
    const { error } = await sb.from('checkins').insert({ invitation_id: invId, guest_id: g.id, people: n });
    if (error) return flash(error.code === '23505' ? `${g.name} sudah tercatat hadir` : 'Gagal mencatat: ' + error.message);
    flash(`${g.name} tercatat hadir · ${n} orang`);
    setHit(null);
    load();
  }
  async function addWalk(e: React.FormEvent) {
    e.preventDefault();
    if (!walk.name.trim()) return;
    const { error } = await sb.from('checkins').insert({ invitation_id: invId, walkin_name: walk.name.trim().slice(0, 60), people: walk.people });
    if (error) return flash('Gagal mencatat: ' + error.message);
    flash(`${walk.name} tercatat`);
    setWalk({ name: '', people: 1 });
    load();
  }
  async function undo(c: Checkin) {
    if (!confirm('Batalkan catatan hadir ini?')) return;
    await sb.from('checkins').delete().eq('id', c.id);
    load();
  }

  if (state === 'loading') return <main className="app"><p className="muted">Menyiapkan…</p></main>;
  if (state !== 'ready')
    return (
      <main className="app">
        <h1>Penerima tamu</h1>
        <p className="card2">
          {state === 'nokey'
            ? 'Halaman ini butuh link khusus penerima tamu. Minta pengantin membukanya dari Dashboard › Tamu & check-in › Penerima tamu.'
            : 'Link penerima tamu ini sudah tidak berlaku. Minta link terbaru ke pengantin.'}
        </p>
      </main>
    );

  const byId = new Map(guests.map((g) => [g.id, g]));
  const arrived = checks.reduce((a, c) => a + c.people, 0);
  const seats = guests.reduce((a, g) => a + g.seats, 0);
  const done = new Set(checks.map((c) => c.guest_id));
  const list = q.trim() ? guests.filter((g) => (g.name + ' ' + (g.grp || '')).toLowerCase().includes(q.toLowerCase())).slice(0, 20) : [];

  return (
    <main className="app" style={{ maxWidth: 560 }}>
      <p className="muted" style={{ margin: 0 }}>Penerima tamu</p>
      <h1 style={{ fontSize: 34 }}>{title}</h1>
      <div className="stats">
        <div className="stat"><b>{arrived}</b><span>orang datang</span></div>
        <div className="stat"><b>{checks.length}</b><span>check-in · {guests.length} undangan</span><div className="bar"><i style={{ width: (seats ? Math.min(100, (arrived / seats) * 100) : 0) + '%' }} /></div></div>
      </div>
      {msg && <p className="hit" role="status" style={{ padding: 12 }}>{msg}</p>}

      {hit && (
        <div className={'hit' + (hit.kind === 'again' ? ' warn' : hit.kind === 'unknown' ? ' bad' : '')} role="alert">
          {hit.kind === 'unknown' ? (
            <>
              <b>QR tidak dikenal</b>
              <p className="muted">Bukan QR undangan ini, atau tamu sudah dihapus dari daftar. Cari namanya manual atau catat sebagai tamu tanpa undangan.</p>
              <button className="btn" onClick={() => setHit(null)}>Tutup</button>
            </>
          ) : (
            <>
              <span className="muted">{hit.kind === 'again' ? `Sudah check-in pukul ${time(hit.at!)}` : 'Selamat datang'}</span>
              <h2>{hit.guest!.name}</h2>
              <p className="muted">{hit.guest!.grp ? hit.guest!.grp + ' · ' : ''}{hit.guest!.seats} kursi</p>
              {hit.kind === 'ok' ? (
                <div className="row2" style={{ marginTop: 10 }}>
                  <button className="btn" aria-label="Kurangi" onClick={() => setPeople(Math.max(1, people - 1))}>−</button>
                  <b style={{ minWidth: 70, textAlign: 'center' }}>{people} orang</b>
                  <button className="btn" aria-label="Tambah" onClick={() => setPeople(Math.min(20, people + 1))}>+</button>
                  <button className="btn fill grow" onClick={() => checkIn(hit.guest!, people)}>Catat hadir</button>
                </div>
              ) : null}
              <button className="btn" style={{ marginTop: 10 }} onClick={() => setHit(null)}>{hit.kind === 'ok' ? 'Batal' : 'Tutup'}</button>
            </>
          )}
        </div>
      )}

      {cam ? (
        <>
          <div className="scan"><video ref={video} playsInline muted /></div>
          <button className="btn" onClick={stopCam} style={{ width: '100%', marginBottom: 14 }}>Matikan kamera</button>
        </>
      ) : (
        <button className="btn fill" onClick={startCam} style={{ width: '100%', minHeight: 56, marginBottom: 14 }}>Pindai QR tamu</button>
      )}
      {camErr && <p className="err">{camErr}</p>}

      <div className="card2">
        <b>Cari nama</b>
        <input style={{ marginTop: 8 }} placeholder="Ketik nama tamu" value={q} onChange={(e) => setQ(e.target.value)} />
        {list.map((g) => (
          <div key={g.id} className="row2" style={{ justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
            <span><b>{g.name}</b> <span className="muted">{g.grp ? '· ' + g.grp : ''} · {g.seats} kursi</span></span>
            {done.has(g.id) ? <span className="ok">Hadir</span> : <button className="btn fill" style={{ minHeight: 36 }} onClick={() => checkIn(g, g.seats)}>Catat</button>}
          </div>
        ))}
        {q.trim() && !list.length && <p className="muted">Tidak ada di daftar. Catat sebagai tamu tanpa undangan di bawah.</p>}
      </div>

      <form className="card2" onSubmit={addWalk}>
        <b>Tamu tanpa undangan</b>
        <div className="row2" style={{ marginTop: 8 }}>
          <input className="grow" placeholder="Nama" value={walk.name} onChange={(e) => setWalk({ ...walk, name: e.target.value })} />
          <select value={walk.people} onChange={(e) => setWalk({ ...walk, people: +e.target.value })} aria-label="Jumlah orang">
            {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n} orang</option>)}
          </select>
          <button className="btn fill">Catat</button>
        </div>
      </form>

      <div className="card2">
        <b>Baru datang</b>
        {!checks.length && <p className="muted">Belum ada.</p>}
        {checks.slice(0, 30).map((c) => (
          <div key={c.id} className="row2" style={{ justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
            <span>{c.guest_id ? byId.get(c.guest_id)?.name || 'Tamu' : `${c.walkin_name} (tanpa undangan)`} <span className="muted">· {c.people} org · {time(c.created_at)}</span></span>
            <button className="btn" style={{ minHeight: 32 }} onClick={() => undo(c)}>Batal</button>
          </div>
        ))}
      </div>
    </main>
  );
}
