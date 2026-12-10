'use client';
import { useEffect, useRef, useState } from 'react';

type Props = { premium: number; eksklusif: number };

const rp = (n: number) => 'Rp' + n.toLocaleString('id-ID');

const ROW1 = [
  ['sogan', 'Sogan Kawung'], ['noir-cover', 'Noir Emas'], ['porselen', 'Porselen Biru'], ['sage', 'Sage Garden'],
  ['zamrud', 'Zamrud'], ['malam', 'Langit Malam'], ['butter', 'Butter'],
];
const ROW2 = [
  ['kamboja-cover', 'Kamboja Bali'], ['eukaliptus', 'Eukaliptus'], ['bordeaux', 'Bordeaux'], ['lilac', 'Lilac Pop'],
  ['ivory', 'Ivory Rose'], ['teluk', 'Teluk Senja'], ['laguna-cover', 'Laguna'],
];
const FANS = [
  { img: 'teluk-cover', x: -64, y: -8, r: -14, d: 0.9 },
  { img: 'zamrud', x: 64, y: -4, r: 12, d: 1.1 },
  { img: 'noir-cover', x: -112, y: 18, r: -24, d: 0.6 },
  { img: 'porselen', x: 112, y: 22, r: 22, d: 0.75 },
];
const FEATURES = [
  {
    img: 'f-stage', title: 'Panggung yang ikut bergerak',
    text: 'Tema seperti Laguna dan Teluk Senja dibangun berlapis: langit, laut, pasangan, lalu daun dan bintang laut di depan. Saat HP dimiringkan, lapisannya bergeser dengan kedalaman berbeda, dan isi undangan berganti di kartu kaca setiap kali tamu menggeser ke atas.',
  },
  {
    img: 'f-camera', title: 'Tamu jadi fotografer',
    text: 'Di acara, tamu memotret langsung dari browser seperti kamera sekali pakai. Setiap tamu punya jatah jepretan, fotonya diberi efek film, lalu semua terbuka bersama pada waktu yang Anda tentukan. Bisa juga ditampilkan langsung di layar proyektor.',
  },
  {
    img: 'f-rsvp', title: 'RSVP yang benar-benar terpakai',
    text: 'Tamu memilih acara yang dihadiri, jumlah orang, dan menjawab pertanyaan Anda, misalnya pilihan menu. Rekapnya langsung terhitung di dashboard dan bisa diunduh ke Excel.',
  },
  {
    img: 'f-gift', title: 'Amplop, QRIS, dan daftar kado',
    text: 'Nomor rekening disalin dengan satu ketukan. Daftar kado membuat tamu bisa menandai barang yang akan dibelikan, jadi tidak ada kado dobel. Uang langsung masuk ke rekening Anda, tidak lewat kami.',
  },
  {
    img: 'f-qr', title: 'Masuk dengan QR',
    text: 'Setiap tamu di daftar mendapat link dengan namanya sendiri dan QR masuk. Penerima tamu cukup memindai dari HP, dan Anda bisa melihat siapa saja yang sudah datang.',
  },
];
const FAQ = [
  ['Apakah tamu perlu memasang aplikasi?', 'Tidak. Undangan, kamera tamu, dan QR masuk semuanya berjalan di browser HP biasa. Tamu cukup membuka link dari WhatsApp.'],
  ['Bisakah saya mencoba tema sebelum membayar?', 'Bisa. Semua tema bisa dicoba dengan data Anda sendiri. Paket berbayar baru diperlukan saat Anda ingin memakai tema atau fitur Premium di undangan yang diterbitkan.'],
  ['Bisakah undangan diubah setelah dibagikan?', 'Bisa, kapan saja. Perubahan langsung terlihat di link yang sama, jadi tidak perlu mengirim ulang ke tamu.'],
  ['Ke mana uang amplop digital masuk?', 'Langsung ke rekening atau QRIS milik Anda. Undangan Beta hanya menampilkan nomornya dan tidak pernah memegang uang tamu.'],
  ['Berapa lama undangan aktif?', 'Paket Lembar aktif 30 hari. Premium dan Eksklusif aktif 1 tahun, termasuk galeri foto dari kamera tamu.'],
  ['Bagaimana kalau ada foto tamu yang kurang pantas?', 'Anda bisa menyembunyikan atau menghapus foto mana pun dari dashboard, dan petugas acara bisa menyembunyikannya langsung dari layar proyektor.'],
];

export default function Landing({ premium, eksklusif }: Props) {
  const hero = useRef<HTMLElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const feat = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [menu, setMenu] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  // amplop terbuka mengikuti scroll + parallax kedalaman
  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, mx = 0, my = 0, cx = 0, cy = 0;
    const els = [...document.querySelectorAll<HTMLElement>('[data-speed]')];
    const frame = () => {
      raf = 0;
      const h = hero.current, sc = scene.current;
      setScrolled(scrollY > 8);
      if (h && sc) {
        const total = h.offsetHeight - innerHeight;
        const p = reduce ? 1 : Math.min(1, Math.max(0, scrollY / Math.max(1, total)));
        cx += (mx - cx) * 0.08; cy += (my - cy) * 0.08;
        sc.style.setProperty('--p', p.toFixed(4));
        sc.style.setProperty('--mx', cx.toFixed(3));
        sc.style.setProperty('--my', cy.toFixed(3));
        if (Math.abs(mx - cx) > 0.001 || Math.abs(my - cy) > 0.001) raf = requestAnimationFrame(frame);
      }
      if (!reduce) for (const el of els) {
        const r = el.getBoundingClientRect();
        const off = (r.top + r.height / 2 - innerHeight / 2) * Number(el.dataset.speed);
        el.style.transform = `translate3d(0,${off.toFixed(1)}px,0)`;
      }
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const move = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; kick(); };
    frame();
    addEventListener('scroll', kick, { passive: true });
    addEventListener('resize', kick);
    addEventListener('pointermove', move, { passive: true });
    return () => { removeEventListener('scroll', kick); removeEventListener('resize', kick); removeEventListener('pointermove', move); cancelAnimationFrame(raf); };
  }, []);

  // fitur aktif mengikuti blok teks yang sedang dibaca
  useEffect(() => {
    const blocks = [...(feat.current?.querySelectorAll<HTMLElement>('.lp-fblock') || [])];
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setActive(Number((e.target as HTMLElement).dataset.i))), { rootMargin: '-45% 0px -45% 0px' });
    blocks.forEach((b) => io.observe(b));
    return () => io.disconnect();
  }, []);

  return (
    <div className="lp">
      <header className={'lp-top' + (scrolled ? ' on' : '')}>
        <div className="lp-wrap lp-bar">
          <a href="/" className="lp-logo" aria-label="Undangan Beta, beranda"><img src="/brand/logo-h.png" alt="Undangan Beta" width={160} height={48} /></a>
          <nav className={'lp-nav' + (menu ? ' open' : '')} aria-label="Navigasi utama">
            <a href="/tema#tema">Tema</a>
            <a href="#fitur" onClick={() => setMenu(false)}>Fitur</a>
            <a href="#harga" onClick={() => setMenu(false)}>Harga</a>
            <a href="#tanya" onClick={() => setMenu(false)}>Tanya jawab</a>
            <a href="/login" className="lp-in">Masuk</a>
            <a href="/dashboard" className="lp-btn sm">Buat undangan</a>
          </nav>
          <button className="lp-burger" aria-expanded={menu} aria-label="Menu" onClick={() => setMenu(!menu)}><span /><span /></button>
        </div>
      </header>

      <main>
        {/* ---------- hero: amplop terbuka saat di-scroll ---------- */}
        <section className="lp-hero" ref={hero}>
          <div className="lp-sticky">
            <div className="lp-wrap lp-hgrid">
              <div className="lp-hcopy">
                <h1>Undangan yang terbuka di tangan tamu.</h1>
                <p>Pilih tema, isi semuanya sendiri, lalu bagikan satu link lewat WhatsApp. Tamu membuka amplop, konfirmasi hadir, memotret di acara, dan masuk dengan QR.</p>
                <div className="lp-ctas">
                  <a href="/dashboard" className="lp-btn">Buat undangan gratis</a>
                  <a href="/tema#tema" className="lp-btn ghost">Lihat 36 tema</a>
                </div>
                <p className="lp-small">Mulai Rp0. Tanpa aplikasi, tanpa desainer.</p>
              </div>

              <div className="lp-scene" ref={scene} aria-hidden="true">
                <div className="lp-glow" />
                <div className="lp-env">
                  <div className="lp-env-back" />
                  <div className="lp-inside">
                  {FANS.map((f) => (
                    <div key={f.img} className="lp-card" style={{ '--fx': f.x, '--fy': f.y, '--fr': f.r, '--fd': f.d } as React.CSSProperties}>
                      <img src={`/shots/${f.img}.jpg`} alt="" loading="eager" />
                    </div>
                  ))}
                  <div className="lp-phone">
                    <img src="/shots/laguna.jpg" alt="" />
                  </div>
                  </div>
                  <div className="lp-env-front" />
                  <div className="lp-flap" />
                  <svg className="lp-spark" viewBox="0 0 60 60"><path d="M18 22 22 4M32 28 46 14M36 40 56 38" /></svg>
                </div>
              </div>
            </div>
            <a href="#tema" className="lp-scroll">Gulir untuk membuka</a>
          </div>
        </section>

        {/* ---------- tema ---------- */}
        <section className="lp-themes" id="tema">
          <div className="lp-wrap lp-head">
            <h2>36 tema, dan setiap tema bisa dicoba dengan nama Anda sendiri.</h2>
            <p>Adat Jawa sampai pantai, klasik sampai minimalis. Setiap tema punya gerak pembuka, susunan foto, dan ornamen yang berbeda.</p>
          </div>
          {[ROW1, ROW2].map((row, i) => (
            <div key={i} className={'lp-marq' + (i ? ' rev' : '')}>
              <div className="lp-track">
                {[...row, ...row].map(([img, name], j) => (
                  <a key={j} href="/tema#tema" className="lp-tile" tabIndex={j >= row.length ? -1 : 0} aria-hidden={j >= row.length}>
                    <img src={`/shots/${img}.jpg`} alt={j < row.length ? `Tema ${name}` : ''} loading="lazy" />
                    <span>{name}</span>
                  </a>
                ))}
              </div>
            </div>
          ))}
          <div className="lp-wrap" style={{ textAlign: 'center' }}><a href="/tema#tema" className="lp-btn ghost">Jelajahi semua tema</a></div>
        </section>

        {/* ---------- fitur: HP menempel, isi berganti ---------- */}
        <section className="lp-feat" id="fitur">
          <div className="lp-wrap lp-fgrid" ref={feat}>
            <div className="lp-fstick">
              <div className="lp-fphone">
                {FEATURES.map((f, i) => <img key={f.img} src={`/shots/${f.img}.jpg`} alt="" className={i === active ? 'on' : ''} loading="lazy" />)}
              </div>
            </div>
            <div className="lp-flist">
              <h2>Dari amplop sampai buku tamu, dalam satu link.</h2>
              {FEATURES.map((f, i) => (
                <article key={f.img} className={'lp-fblock' + (i === active ? ' on' : '')} data-i={i}>
                  <img className="lp-fmob" src={`/shots/${f.img}.jpg`} alt="" loading="lazy" />
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- cara kerja ---------- */}
        <section className="lp-steps">
          <div className="lp-wrap">
            <h2>Siap dibagikan malam ini.</h2>
            <ol>
              <li><h3>Pilih tema</h3><p>Coba sebanyak apa pun. Pratinjau langsung memakai nama dan tanggal Anda.</p></li>
              <li><h3>Isi sendiri</h3><p>Nama lengkap, orang tua, acara dan pin lokasi, foto, musik, kata-kata. Ada bantuan menulis bila buntu.</p></li>
              <li><h3>Bagikan per tamu</h3><p>Tempel daftar tamu, lalu kirim lewat WhatsApp. Setiap tamu disapa dengan namanya dan mendapat QR masuk.</p></li>
            </ol>
          </div>
        </section>

        {/* ---------- harga ---------- */}
        <section className="lp-price" id="harga">
          <div className="lp-wrap">
            <div className="lp-head"><h2>Bayar sekali, tanpa langganan.</h2><p>Mulai gratis. Naik paket kapan saja, cukup bayar selisihnya.</p></div>
            <div className="lp-plans">
              <div className="lp-plan">
                <h3>Lembar</h3><div className="lp-amt">Rp0<small>aktif 30 hari</small></div>
                <ul><li>8 tema gratis</li><li>Info acara, hitung mundur, peta</li><li>RSVP dan ucapan</li><li>Logo Undangan Beta di bawah halaman</li></ul>
                <a href="/dashboard" className="lp-btn ghost">Mulai gratis</a>
              </div>
              <div className="lp-plan hi">
                <h3>Premium</h3><div className="lp-amt">{rp(premium)}<small>aktif 1 tahun</small></div>
                <ul><li>Semua 36 tema, parallax dan Panggung 3D</li><li>Kamera tamu, 10 jepretan per tamu</li><li>Musik koleksi atau lagu sendiri</li><li>Galeri 12 foto dan kisah cinta</li><li>Amplop digital, QRIS, daftar kado</li><li>Daftar tamu dan QR masuk</li><li>Tanpa logo Undangan Beta</li></ul>
                <a href="/dashboard" className="lp-btn light">Pilih Premium</a>
              </div>
              <div className="lp-plan">
                <h3>Eksklusif</h3><div className="lp-amt">{rp(eksklusif)}<small>aktif 1 tahun</small></div>
                <ul><li>Semua isi Premium</li><li>Kamera tamu hingga 27 jepretan</li><li>Layar foto langsung untuk proyektor</li><li>Galeri 30 foto</li><li>Kartu meja dengan QR</li></ul>
                <a href="/dashboard" className="lp-btn ghost">Pilih Eksklusif</a>
              </div>
            </div>
          </div>
        </section>

        {/* ---------- tanya jawab ---------- */}
        <section className="lp-faq" id="tanya">
          <div className="lp-wrap lp-faqgrid">
            <h2>Yang sering ditanyakan</h2>
            <div>
              {FAQ.map(([q, a]) => (
                <details key={q}><summary>{q}</summary><p>{a}</p></details>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- penutup ---------- */}
        <section className="lp-end">
          <div className="lp-wrap lp-endin">
            <img src="/brand/mark-256.png" alt="" className="lp-endmark" data-speed="-0.12" width={256} height={226} />
            <div>
              <h2>Tanggal sudah ditentukan. Undangannya tinggal dibuat.</h2>
              <a href="/dashboard" className="lp-btn light">Buat undangan gratis</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap lp-footin">
          <div><img src="/brand/logo-h.png" alt="Undangan Beta" width={140} height={42} /><p>Undangan online, lebih mudah dan bermakna.</p></div>
          <nav aria-label="Tautan bawah"><a href="/tema#tema">Tema</a><a href="#harga">Harga</a><a href="#tanya">Tanya jawab</a><a href="/login">Masuk</a></nav>
        </div>
      </footer>
    </div>
  );
}
