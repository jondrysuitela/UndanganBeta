'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { supabaseBrowser } from '@/lib/supabase/client';
import { joinAsUsher } from '@/lib/usher';

type P = { id: string; guest_name: string; path: string; hidden: boolean; created_at: string };
const SLIDE_MS = 7000;

export default function Wall({ invId, slug, names }: { invId: string; slug: string; names: string }) {
  const sb = useMemo(() => supabaseBrowser(), []);
  const [state, setState] = useState<'loading' | 'nokey' | 'denied' | 'ready'>('loading');
  const [list, setList] = useState<P[]>([]);
  const [cur, setCur] = useState<P | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [qr, setQr] = useState('');
  const [mod, setMod] = useState(false);
  const [ui, setUi] = useState(true);
  const [bump, setBump] = useState(0);
  const urls = useRef(new Map<string, string>());
  const seen = useRef(new Set<string>());
  const fresh = useRef<P[]>([]);
  const listRef = useRef<P[]>([]);
  const first = useRef(true);
  listRef.current = list;

  const load = useCallback(async () => {
    const { data, error } = await sb.from('photos').select('id,guest_name,path,hidden,created_at').eq('invitation_id', invId).order('created_at', { ascending: false }).limit(400);
    if (error) return;
    const rows = (data || []) as P[];
    const need = rows.map((r) => r.path).filter((p) => !urls.current.has(p));
    for (let i = 0; i < need.length; i += 100) {
      const { data: s } = await sb.storage.from('photos').createSignedUrls(need.slice(i, i + 100), 3600 * 12);
      (s || []).forEach((x) => x.signedUrl && x.path && urls.current.set(x.path, x.signedUrl));
    }
    // foto baru (setelah layar dibuka) didahulukan
    let added = 0;
    rows.forEach((r) => {
      if (seen.current.has(r.id)) return;
      seen.current.add(r.id);
      if (!first.current && !r.hidden) { fresh.current.push(r); added++; }
    });
    // tampilkan foto baru saat itu juga, kecuali masih ada antrean foto baru yang sedang diputar
    if (added && fresh.current.length === added) setBump((b) => b + 1);
    first.current = false;
    const hiddenNow = new Set(rows.filter((r) => r.hidden).map((r) => r.id));
    fresh.current = fresh.current.filter((r) => !hiddenNow.has(r.id));
    setList(rows);
    setCur((c) => (c && hiddenNow.has(c.id) ? null : c));
  }, [sb, invId]);

  useEffect(() => {
    joinAsUsher(sb, invId, 'Layar foto').then(async (r) => {
      if (r !== 'ok') return setState(r);
      await load();
      setState('ready');
    });
    QRCode.toDataURL(`${location.origin}/${slug}#kamera`, { width: 420, margin: 1 }).then(setQr);
  }, [sb, invId, slug, load]);

  useEffect(() => {
    if (state !== 'ready') return;
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, [state, load]);

  // ganti foto
  const next = useCallback(() => {
    const vis = listRef.current.filter((p) => !p.hidden && urls.current.has(p.path));
    const n = fresh.current.shift();
    if (n && urls.current.has(n.path)) { setIsNew(true); setCur(n); return; }
    if (!vis.length) return setCur(null);
    setIsNew(false);
    setCur((c) => {
      if (vis.length === 1) return vis[0];
      let p = vis[Math.floor(Math.random() * vis.length)];
      if (c && p.id === c.id) p = vis[(vis.indexOf(p) + 1) % vis.length];
      return p;
    });
  }, []);
  useEffect(() => {
    if (state !== 'ready') return;
    next();
    const t = setInterval(next, SLIDE_MS);
    return () => clearInterval(t);
  }, [state, next, bump]);

  // sembunyikan tombol saat mouse diam
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const wake = () => { setUi(true); clearTimeout(t); t = setTimeout(() => setUi(false), 3000); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'f' || e.key === 'F') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
      if (e.key === 'm' || e.key === 'M') setMod((m) => !m);
      if (e.key === 'ArrowRight' || e.key === ' ') next();
    };
    wake();
    addEventListener('mousemove', wake);
    addEventListener('keydown', key);
    return () => { removeEventListener('mousemove', wake); removeEventListener('keydown', key); clearTimeout(t); };
  }, [next]);

  async function toggle(p: P) {
    const { error } = await sb.from('photos').update({ hidden: !p.hidden }).eq('id', p.id);
    if (!error) setList((l) => l.map((x) => (x.id === p.id ? { ...x, hidden: !p.hidden } : x)));
    if (!p.hidden && cur?.id === p.id) next();
  }

  if (state !== 'ready')
    return (
      <main className="wall msg">
        <p>{state === 'loading' ? 'Menyiapkan layar…' : state === 'nokey'
          ? 'Layar ini butuh link khusus. Pengantin bisa menyalinnya di Dashboard › Foto kamera tamu.'
          : 'Link layar ini sudah tidak berlaku. Minta link terbaru ke pengantin.'}</p>
      </main>
    );

  const vis = list.filter((p) => !p.hidden);
  const url = cur ? urls.current.get(cur.path) : '';
  return (
    <main className={'wall' + (ui ? '' : ' idle')}>
      {url && <div className="wbg" key={'b' + cur!.id} style={{ backgroundImage: `url("${url}")` }} />}
      <section className="wstage">
        {url ? (
          <figure className="wpol" key={cur!.id}>
            {isNew && <span className="wnew">Baru saja</span>}
            <img src={url} alt={`Foto dari ${cur!.guest_name}`} />
            <figcaption>{cur!.guest_name}<small>{new Date(cur!.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</small></figcaption>
          </figure>
        ) : (
          <div className="wempty">Belum ada foto.<br />Jadilah yang pertama memotret!</div>
        )}
      </section>
      <aside className="wside">
        <p className="wk">Pernikahan</p>
        <h1>{names}</h1>
        <div className="wqr">{qr && <img src={qr} alt="QR kamera tamu" />}</div>
        <p className="wcta">Pindai, potret, dan fotomu tampil di layar ini</p>
        <p className="wcount">{vis.length} foto dari {new Set(vis.map((p) => p.guest_name)).size} tamu</p>
        <div className="wstrip">
          {vis.slice(0, 6).map((p) => urls.current.get(p.path) && <img key={p.id} src={urls.current.get(p.path)} alt="" />)}
        </div>
      </aside>
      <div className="wbtns">
        <button onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())}>Layar penuh (F)</button>
        <button onClick={() => setMod(true)}>Moderasi (M)</button>
        <button onClick={next}>Berikutnya →</button>
      </div>
      {mod && (
        <div className="wmod" role="dialog" aria-modal="true" aria-label="Moderasi foto">
          <div className="wmodh">
            <b>Moderasi · klik foto untuk sembunyikan/tampilkan</b>
            <button onClick={() => setMod(false)}>Selesai</button>
          </div>
          <div className="wmodg">
            {list.map((p) => (
              <button key={p.id} className={p.hidden ? 'off' : ''} onClick={() => toggle(p)} aria-pressed={p.hidden} aria-label={`${p.guest_name}, ${p.hidden ? 'disembunyikan' : 'tampil'}`}>
                {urls.current.get(p.path) && <img src={urls.current.get(p.path)} alt="" loading="lazy" />}
                <span>{p.hidden ? 'Disembunyikan' : p.guest_name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
