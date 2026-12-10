import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireAdmin, approveReseller, suspendReseller, createPromo, togglePromo, setCommission, setPlan } from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin · Rangkai', robots: { index: false } };
const rp = (n: number) => 'Rp' + (n || 0).toLocaleString('id-ID');
const d = (t: string) => new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: '2-digit' });

export default async function Admin() {
  let admin;
  try { admin = await requireAdmin(); } catch { notFound(); }
  const [res, pro, com, pay] = await Promise.all([
    admin.from('resellers').select('*').order('created_at', { ascending: false }),
    admin.from('promos').select('*').order('created_at', { ascending: false }),
    admin.from('commissions').select('*, resellers(name,code,bank)').order('created_at', { ascending: false }).limit(100),
    admin.from('payments').select('order_id,plan,amount,discount,promo_code,status,created_at').order('created_at', { ascending: false }).limit(30),
  ]);
  const paid = (pay.data || []).filter((p) => p.status === 'paid');
  const owed = (com.data || []).filter((c) => c.status === 'approved').reduce((a, c) => a + c.amount, 0);

  return (
    <main className="app">
      <div className="top">
        <a className="logo" href="/" style={{ fontSize: 26 }}>Rangkai</a>
        <a className="btn" href="/dashboard" style={{ minHeight: 40 }}>Dashboard</a>
      </div>
      <h1>Admin</h1>
      <div className="stats">
        <div className="stat"><b>{rp(paid.reduce((a, p) => a + p.amount, 0))}</b><span>pemasukan (30 transaksi terakhir)</span></div>
        <div className="stat"><b>{(res.data || []).filter((r) => r.status === 'pending').length}</b><span>reseller menunggu</span></div>
        <div className="stat"><b>{rp(owed)}</b><span>komisi belum ditransfer</span></div>
      </div>

      <section className="card2">
        <b>Reseller</b>
        <div className="tbl" style={{ marginTop: 8 }}>
          <table>
            <thead><tr><th>Nama</th><th>Kode</th><th>Kontak & rekening</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              {(res.data || []).map((r) => (
                <tr key={r.id}>
                  <td><b>{r.name}</b><div className="muted">{d(r.created_at)}</div></td>
                  <td>{r.code}<div className="muted">komisi {r.commission_pct}%</div></td>
                  <td className="muted">{r.phone}<br />{r.bank}</td>
                  <td>{r.status}</td>
                  <td>
                    <form action={approveReseller} className="row2" style={{ gap: 6 }}>
                      <input type="hidden" name="id" value={r.id} />
                      <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>Komisi<input name="pct" defaultValue={r.commission_pct} style={{ width: 64, minHeight: 34 }} />%</label>
                      <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>Diskon<input name="disc" defaultValue={10} style={{ width: 64, minHeight: 34 }} />%</label>
                      <button className="btn fill" style={{ minHeight: 34 }}>{r.status === 'active' ? 'Perbarui' : 'Setujui'}</button>
                    </form>
                    {r.status === 'active' && (
                      <form action={suspendReseller} style={{ marginTop: 6 }}><input type="hidden" name="id" value={r.id} /><button className="btn" style={{ minHeight: 34 }}>Nonaktifkan</button></form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!res.data?.length && <p className="muted">Belum ada pendaftar. Halaman pendaftaran: /reseller</p>}
        </div>
      </section>

      <section className="card2">
        <b>Kode promo</b>
        <form action={createPromo} className="row2" style={{ margin: '10px 0 14px', gap: 8 }}>
          <input name="code" placeholder="KODE" required pattern="[A-Za-z0-9]{4,24}" style={{ maxWidth: 150, textTransform: 'uppercase' }} />
          <select name="kind" defaultValue="percent"><option value="percent">Persen</option><option value="amount">Rupiah</option></select>
          <input name="value" type="number" min={1} required placeholder="Nilai" style={{ maxWidth: 110 }} />
          <input name="max" type="number" min={1} placeholder="Kuota" style={{ maxWidth: 100 }} />
          <input name="ends" type="date" style={{ maxWidth: 170 }} aria-label="Berlaku sampai" />
          <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><input type="checkbox" name="plan_premium" defaultChecked style={{ width: 18, minHeight: 18 }} />Premium</label>
          <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}><input type="checkbox" name="plan_eksklusif" defaultChecked style={{ width: 18, minHeight: 18 }} />Eksklusif</label>
          <input name="note" placeholder="Catatan" style={{ maxWidth: 180 }} />
          <button className="btn fill">Buat kode</button>
        </form>
        <div className="tbl">
          <table>
            <thead><tr><th>Kode</th><th>Potongan</th><th>Paket</th><th>Dipakai</th><th>Berlaku s.d.</th><th></th></tr></thead>
            <tbody>
              {(pro.data || []).map((p) => (
                <tr key={p.code}>
                  <td><b>{p.code}</b><div className="muted">{p.reseller_id ? 'reseller' : p.note}</div></td>
                  <td>{p.kind === 'percent' ? p.value + '%' : rp(p.value)}</td>
                  <td>{(p.plans as string[]).join(', ')}</td>
                  <td>{p.used}{p.max_uses ? ' / ' + p.max_uses : ''}</td>
                  <td>{p.ends_at ? d(p.ends_at) : '–'}</td>
                  <td>
                    <form action={togglePromo}><input type="hidden" name="code" value={p.code} /><input type="hidden" name="active" value={p.active ? '0' : '1'} />
                      <button className="btn" style={{ minHeight: 34 }}>{p.active ? 'Matikan' : 'Aktifkan'}</button></form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card2">
        <b>Komisi reseller</b>
        <div className="tbl" style={{ marginTop: 8 }}>
          <table>
            <thead><tr><th>Tanggal</th><th>Reseller</th><th>Penjualan</th><th>Komisi</th><th>Status</th></tr></thead>
            <tbody>
              {(com.data || []).map((c) => {
                const r = c.resellers as { name?: string; code?: string; bank?: string } | null;
                return (
                  <tr key={c.order_id}>
                    <td>{d(c.created_at)}</td>
                    <td><b>{r?.name}</b> <span className="muted">{r?.code}</span><div className="muted">{r?.bank}</div></td>
                    <td>{c.plan} · {rp(c.sale)}</td>
                    <td>{rp(c.amount)}</td>
                    <td>
                      <form action={setCommission} className="row2" style={{ gap: 6 }}>
                        <input type="hidden" name="order" value={c.order_id} />
                        <select name="status" defaultValue={c.status}><option value="approved">Belum ditransfer</option><option value="paid">Sudah ditransfer</option><option value="void">Batal</option></select>
                        <button className="btn" style={{ minHeight: 34 }}>Simpan</button>
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!com.data?.length && <p className="muted">Belum ada komisi.</p>}
        </div>
      </section>

      <section className="card2">
        <b>Aktifkan paket manual</b>
        <p className="muted" style={{ margin: '4px 0 10px' }}>Untuk pembayaran transfer manual selama Midtrans belum tersambung. Berlaku 1 tahun.</p>
        <form action={setPlan} className="row2" style={{ gap: 8 }}>
          <input name="slug" placeholder="alamat undangan, mis. raka-nadia" required style={{ maxWidth: 280 }} />
          <select name="plan" defaultValue="premium"><option value="premium">Premium</option><option value="eksklusif">Eksklusif</option><option value="lembar">Lembar (turunkan)</option></select>
          <button className="btn fill">Terapkan</button>
        </form>
      </section>

      <section className="card2">
        <b>Transaksi terakhir</b>
        <div className="tbl" style={{ marginTop: 8 }}>
          <table>
            <thead><tr><th>Tanggal</th><th>Order</th><th>Paket</th><th>Dibayar</th><th>Promo</th><th>Status</th></tr></thead>
            <tbody>
              {(pay.data || []).map((p) => (
                <tr key={p.order_id}><td>{d(p.created_at)}</td><td className="muted">{p.order_id}</td><td>{p.plan}</td><td>{rp(p.amount)}</td><td>{p.promo_code ? `${p.promo_code} (−${rp(p.discount)})` : '–'}</td><td>{p.status}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
