import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import ResellerForm from './ResellerForm';
import CopyBtn from './CopyBtn';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Program reseller · Rangkai' };

const rp = (n: number) => 'Rp' + n.toLocaleString('id-ID');

export default async function Reseller() {
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user || auth.user.is_anonymous) redirect('/login?next=/reseller');
  const { data: r } = await sb.from('resellers').select('*').eq('user_id', auth.user.id).maybeSingle();
  const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://undanganbeta.vercel.app';

  let body: React.ReactNode;
  if (!r) {
    body = (
      <>
        <p className="card2">
          Ajak pasangan lain membuat undangan di Rangkai. Mereka dapat potongan harga dengan kode Anda, Anda dapat komisi dari setiap paket
          Premium atau Eksklusif yang dibayar. Komisi dihitung dari jumlah yang benar-benar dibayar dan ditransfer ke rekening Anda.
        </p>
        <ResellerForm />
      </>
    );
  } else if (r.status !== 'active') {
    body = (
      <div className="card2">
        <b>{r.status === 'pending' ? 'Pendaftaran sedang ditinjau' : 'Akun reseller dinonaktifkan'}</b>
        <p className="muted" style={{ marginTop: 6 }}>
          {r.status === 'pending'
            ? `Kode yang Anda ajukan: ${r.code}. Begitu disetujui, link dan statistik penjualan muncul di halaman ini.`
            : 'Hubungi admin Rangkai bila menurut Anda ini keliru.'}
        </p>
        {r.status === 'pending' && <ResellerForm initial={r} />}
      </div>
    );
  } else {
    const [{ data: promos }, { data: com }] = await Promise.all([
      sb.from('promos').select('code,kind,value,used,active').eq('reseller_id', r.id),
      sb.from('commissions').select('*').eq('reseller_id', r.id).order('created_at', { ascending: false }),
    ]);
    const list = com || [];
    const earned = list.filter((c) => c.status !== 'void').reduce((a, c) => a + c.amount, 0);
    const paid = list.filter((c) => c.status === 'paid').reduce((a, c) => a + c.amount, 0);
    const p = promos?.[0];
    const link = `${site}/?ref=${r.code}`;
    body = (
      <>
        <div className="stats">
          <div className="stat"><b>{list.filter((c) => c.status !== 'void').length}</b><span>paket terjual</span></div>
          <div className="stat"><b>{rp(earned)}</b><span>total komisi ({r.commission_pct}%)</span></div>
          <div className="stat"><b>{rp(earned - paid)}</b><span>belum ditransfer</span></div>
          <div className="stat"><b>{rp(paid)}</b><span>sudah ditransfer</span></div>
        </div>
        <div className="card2">
          <b>Kode Anda: {r.code}</b>
          <p className="muted" style={{ margin: '4px 0 10px' }}>
            {p ? `Pembeli dapat potongan ${p.kind === 'percent' ? p.value + '%' : rp(p.value)}. ` : ''}
            Bagikan link ini. Kodenya tersimpan 30 hari di browser pembeli dan terpakai otomatis saat bayar, atau pembeli bisa mengetik kodenya sendiri.
          </p>
          <input readOnly value={link} />
          <div className="row2" style={{ marginTop: 10 }}>
            <CopyBtn text={link} label="Salin link" />
            <CopyBtn text={r.code} label="Salin kode" />
            <a className="btn" target="_blank" rel="noopener" href={`https://wa.me/?text=${encodeURIComponent(`Bikin undangan pernikahan digital di Rangkai, ada kamera tamu juga. Pakai kode ${r.code} biar dapat potongan: ${link}`)}`}>Bagikan ke WhatsApp</a>
          </div>
        </div>
        <div className="card2">
          <b>Riwayat komisi</b>
          {!list.length ? <p className="muted" style={{ marginTop: 6 }}>Belum ada penjualan.</p> : (
            <div className="tbl" style={{ marginTop: 8 }}>
              <table>
                <thead><tr><th>Tanggal</th><th>Paket</th><th>Dibayar pembeli</th><th>Komisi</th><th>Status</th></tr></thead>
                <tbody>
                  {list.map((c) => (
                    <tr key={c.order_id}>
                      <td>{new Date(c.created_at).toLocaleDateString('id-ID')}</td>
                      <td>{c.plan}</td><td>{rp(c.sale)}</td><td>{rp(c.amount)}</td>
                      <td>{c.status === 'paid' ? <span className="ok">Ditransfer</span> : c.status === 'void' ? 'Batal' : 'Menunggu transfer'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="card2">
          <b>Rekening pencairan</b>
          <ResellerForm initial={r} bankOnly />
        </div>
      </>
    );
  }

  return (
    <main className="app">
      <div className="top">
        <a className="logo" href="/" style={{ fontSize: 26 }}>Rangkai</a>
        <a className="btn" href="/dashboard" style={{ minHeight: 40 }}>Dashboard</a>
      </div>
      <h1>Program reseller</h1>
      {body}
    </main>
  );
}
