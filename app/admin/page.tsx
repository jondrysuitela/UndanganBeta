import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  requireAdmin, setPlan, setStatus, deleteInvitation, setAdmin, createPromo, togglePromo, deletePromo, moderateWish,
} from './actions';
import Confirm from './Confirm';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin · Rangkai', robots: { index: false } };

const rp = (n: number) => 'Rp' + (n || 0).toLocaleString('id-ID');
const d = (t?: string | null) => (t ? new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: '2-digit' }) : '–');
const TABS = [
  ['ringkasan', 'Ringkasan'], ['undangan', 'Undangan'], ['pengguna', 'Pengguna'], ['bayar', 'Pembayaran'], ['promo', 'Kode promo'], ['ucapan', 'Moderasi ucapan'],
] as const;
type Tab = (typeof TABS)[number][0];
type Inv = { id: string; slug: string; owner: string; plan: string; status: string; paid_until: string | null; created_at: string; data: { g1?: string; g2?: string; events?: { date?: string }[] } };

export default async function Admin({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  const sp = await searchParams;
  let ctx;
  try { ctx = await requireAdmin(); } catch { notFound(); }
  const { admin } = ctx;
  const tab: Tab = (TABS.find(([k]) => k === sp.tab)?.[0] || 'ringkasan') as Tab;
  const q = (sp.q || '').trim().toLowerCase();

  const usersRes = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const users = (usersRes.data?.users || []).filter((u) => !u.is_anonymous);
  const email = new Map(users.map((u) => [u.id, u.email || '']));
  const { data: adminsRows } = await admin.from('admins').select('user_id');
  const admins = new Set((adminsRows || []).map((a) => a.user_id));

  let body: React.ReactNode = null;

  if (tab === 'ringkasan') {
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    const cnt = async (t: string, f?: (x: any) => any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
      let x = admin.from(t).select('*', { count: 'exact', head: true });
      if (f) x = f(x);
      return (await x).count || 0;
    };
    const [inv, pub, prem, eks, photos, wishes, guests, opens, paidRows, recent] = await Promise.all([
      cnt('invitations'), cnt('invitations', (x) => x.eq('status', 'published')), cnt('invitations', (x) => x.eq('plan', 'premium')),
      cnt('invitations', (x) => x.eq('plan', 'eksklusif')), cnt('photos'), cnt('wishes'), cnt('guests'), cnt('opens'),
      admin.from('payments').select('amount,created_at').eq('status', 'paid'),
      admin.from('invitations').select('id,slug,owner,plan,status,created_at,data').order('created_at', { ascending: false }).limit(8),
    ]);
    const paid = paidRows.data || [];
    const rev = paid.reduce((a, p) => a + p.amount, 0);
    const rev7 = paid.filter((p) => p.created_at >= since).reduce((a, p) => a + p.amount, 0);
    const new7 = users.filter((u) => u.created_at >= since).length;
    body = (
      <>
        <div className="stats">
          <div className="stat"><b>{users.length}</b><span>pengguna · +{new7} minggu ini</span></div>
          <div className="stat"><b>{inv}</b><span>undangan · {pub} terbit</span></div>
          <div className="stat"><b>{prem + eks}</b><span>berbayar · {prem} Premium, {eks} Eksklusif</span></div>
          <div className="stat"><b>{rp(rev)}</b><span>pemasukan · {rp(rev7)} minggu ini</span></div>
          <div className="stat"><b>{photos}</b><span>foto kamera tamu</span></div>
          <div className="stat"><b>{wishes}</b><span>RSVP & ucapan · {guests} tamu terdaftar · {opens} kunjungan</span></div>
        </div>
        <div className="card2">
          <b>Undangan terbaru</b>
          <InvTable rows={(recent.data || []) as Inv[]} email={email} />
        </div>
      </>
    );
  }

  if (tab === 'undangan') {
    let x = admin.from('invitations').select('id,slug,owner,plan,status,paid_until,created_at,data').order('created_at', { ascending: false }).limit(200);
    if (q) {
      const ownerIds = users.filter((u) => (u.email || '').toLowerCase().includes(q)).map((u) => u.id);
      x = x.or([`slug.ilike.%${q.replace(/[%,()]/g, '')}%`, ownerIds.length ? `owner.in.(${ownerIds.join(',')})` : ''].filter(Boolean).join(','));
    }
    const { data } = await x;
    body = (
      <div className="card2">
        <Search tab={tab} q={sp.q} ph="Cari alamat undangan atau email pemilik" />
        <InvTable rows={(data || []) as Inv[]} email={email} actions />
        <hr style={{ border: 0, borderTop: '1px solid var(--line)', margin: '20px 0' }} />
        <b>Aktifkan paket dari transfer manual</b>
        <p className="muted" style={{ margin: '4px 0 10px' }}>Berlaku 1 tahun. Centang "catat pembayaran" supaya masuk laporan pemasukan.</p>
        <form action={setPlan} className="row2" style={{ gap: 8 }}>
          <input name="slug" placeholder="alamat undangan, mis. raka-nadia" required style={{ maxWidth: 260 }} />
          <select name="plan" defaultValue="premium"><option value="premium">Premium</option><option value="eksklusif">Eksklusif</option></select>
          <input name="amount" type="number" min={0} placeholder="Nominal (Rp)" style={{ maxWidth: 150 }} />
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400 }}><input type="checkbox" name="record" defaultChecked style={{ width: 18, minHeight: 18 }} />Catat pembayaran</label>
          <button className="btn fill">Aktifkan</button>
        </form>
      </div>
    );
  }

  if (tab === 'pengguna') {
    const { data: invs } = await admin.from('invitations').select('owner,plan');
    const per = new Map<string, { n: number; paid: number }>();
    (invs || []).forEach((i) => { const c = per.get(i.owner) || { n: 0, paid: 0 }; c.n++; if (i.plan !== 'lembar') c.paid++; per.set(i.owner, c); });
    const list = users.filter((u) => !q || (u.email || '').toLowerCase().includes(q)).sort((a, b) => b.created_at.localeCompare(a.created_at));
    body = (
      <div className="card2">
        <Search tab={tab} q={sp.q} ph="Cari email" />
        <div className="tbl">
          <table>
            <thead><tr><th>Email</th><th>Daftar</th><th>Terakhir masuk</th><th>Undangan</th><th>Admin</th></tr></thead>
            <tbody>
              {list.map((u) => (
                <tr key={u.id}>
                  <td><b>{u.email}</b><div className="muted">{u.app_metadata?.provider || 'email'}</div></td>
                  <td>{d(u.created_at)}</td>
                  <td>{d(u.last_sign_in_at)}</td>
                  <td>{per.get(u.id)?.n || 0}{per.get(u.id)?.paid ? ` · ${per.get(u.id)!.paid} berbayar` : ''}
                    {(per.get(u.id)?.n || 0) > 0 && <div><a className="muted" href={`/admin?tab=undangan&q=${encodeURIComponent(u.email || '')}`}>lihat</a></div>}</td>
                  <td>
                    <form action={setAdmin}>
                      <input type="hidden" name="uid" value={u.id} /><input type="hidden" name="on" value={admins.has(u.id) ? '0' : '1'} />
                      {admins.has(u.id)
                        ? <Confirm msg={`Cabut akses admin ${u.email}?`}>Admin · cabut</Confirm>
                        : <Confirm msg={`Jadikan ${u.email} admin? Admin bisa melihat semua undangan dan mengubah paket.`}>Jadikan admin</Confirm>}
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (tab === 'bayar') {
    const { data } = await admin.from('payments').select('*').order('created_at', { ascending: false }).limit(200);
    const { data: invs } = await admin.from('invitations').select('id,slug');
    const slug = new Map((invs || []).map((i) => [i.id, i.slug]));
    const rows = data || [];
    const paid = rows.filter((p) => p.status === 'paid');
    body = (
      <>
        <div className="stats">
          <div className="stat"><b>{rp(paid.reduce((a, p) => a + p.amount, 0))}</b><span>lunas ({paid.length})</span></div>
          <div className="stat"><b>{rows.filter((p) => p.status === 'pending').length}</b><span>menunggu bayar</span></div>
          <div className="stat"><b>{rp(paid.reduce((a, p) => a + (p.discount || 0), 0))}</b><span>total potongan promo</span></div>
        </div>
        <div className="card2">
          {!rows.length ? <p className="muted">Belum ada transaksi.</p> : (
            <div className="tbl">
              <table>
                <thead><tr><th>Tanggal</th><th>Undangan</th><th>Pemilik</th><th>Paket</th><th>Dibayar</th><th>Promo</th><th>Status</th></tr></thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.order_id}>
                      <td>{d(p.created_at)}<div className="muted" style={{ fontSize: 11 }}>{p.order_id}</div></td>
                      <td>/{slug.get(p.invitation_id) || '–'}</td>
                      <td className="muted">{email.get(p.owner)}</td>
                      <td>{p.plan}</td><td>{rp(p.amount)}</td>
                      <td>{p.promo_code ? `${p.promo_code} (−${rp(p.discount)})` : '–'}</td>
                      <td>{p.status === 'paid' ? <span className="ok">lunas</span> : p.status}{p.raw?.manual ? ' · manual' : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </>
    );
  }

  if (tab === 'promo') {
    const { data } = await admin.from('promos').select('*').order('created_at', { ascending: false });
    body = (
      <div className="card2">
        <b>Buat kode promo</b>
        <form action={createPromo} className="row2" style={{ margin: '10px 0 18px', gap: 8 }}>
          <input name="code" placeholder="KODE" required pattern="[A-Za-z0-9]{4,24}" style={{ maxWidth: 150, textTransform: 'uppercase' }} />
          <select name="kind" defaultValue="percent"><option value="percent">Persen</option><option value="amount">Rupiah</option></select>
          <input name="value" type="number" min={1} required placeholder="Nilai" style={{ maxWidth: 110 }} />
          <input name="max" type="number" min={1} placeholder="Kuota" style={{ maxWidth: 100 }} />
          <input name="ends" type="date" style={{ maxWidth: 170 }} aria-label="Berlaku sampai" />
          <label style={{ display: 'flex', gap: 4, alignItems: 'center', fontWeight: 400 }}><input type="checkbox" name="plan_premium" defaultChecked style={{ width: 18, minHeight: 18 }} />Premium</label>
          <label style={{ display: 'flex', gap: 4, alignItems: 'center', fontWeight: 400 }}><input type="checkbox" name="plan_eksklusif" defaultChecked style={{ width: 18, minHeight: 18 }} />Eksklusif</label>
          <input name="note" placeholder="Catatan" style={{ maxWidth: 180 }} />
          <button className="btn fill">Buat kode</button>
        </form>
        <div className="tbl">
          <table>
            <thead><tr><th>Kode</th><th>Potongan</th><th>Paket</th><th>Dipakai</th><th>Berlaku s.d.</th><th></th></tr></thead>
            <tbody>
              {(data || []).map((p) => (
                <tr key={p.code}>
                  <td><b>{p.code}</b>{!p.active && <span className="muted"> · mati</span>}<div className="muted">{p.note}</div></td>
                  <td>{p.kind === 'percent' ? p.value + '%' : rp(p.value)}</td>
                  <td>{(p.plans as string[]).join(', ')}</td>
                  <td>{p.used}{p.max_uses ? ' / ' + p.max_uses : ''}</td>
                  <td>{d(p.ends_at)}</td>
                  <td>
                    <div className="acts2">
                      <form action={togglePromo}><input type="hidden" name="code" value={p.code} /><input type="hidden" name="active" value={p.active ? '0' : '1'} />
                        <button className="btn" style={{ minHeight: 34 }}>{p.active ? 'Matikan' : 'Aktifkan'}</button></form>
                      <form action={deletePromo}><input type="hidden" name="code" value={p.code} /><Confirm msg={`Hapus kode ${p.code}?`}>Hapus</Confirm></form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data?.length && <p className="muted">Belum ada kode promo.</p>}
        </div>
      </div>
    );
  }

  if (tab === 'ucapan') {
    let x = admin.from('wishes').select('id,name,attend,message,hidden,created_at,invitation_id').order('created_at', { ascending: false }).limit(150);
    if (q) x = x.or(`message.ilike.%${q.replace(/[%,()]/g, '')}%,name.ilike.%${q.replace(/[%,()]/g, '')}%`);
    const [{ data }, { data: invs }] = await Promise.all([x, admin.from('invitations').select('id,slug')]);
    const slug = new Map((invs || []).map((i) => [i.id, i.slug]));
    body = (
      <div className="card2">
        <p className="muted" style={{ marginBottom: 10 }}>Ucapan terbaru dari semua undangan. Sembunyikan yang berisi spam atau kata kasar; pemilik undangan juga bisa melakukannya sendiri.</p>
        <Search tab={tab} q={sp.q} ph="Cari kata dalam ucapan atau nama" />
        <div className="tbl">
          <table>
            <thead><tr><th>Waktu</th><th>Undangan</th><th>Nama</th><th>Ucapan</th><th></th></tr></thead>
            <tbody>
              {(data || []).map((w) => (
                <tr key={w.id} style={w.hidden ? { opacity: 0.5 } : undefined}>
                  <td>{d(w.created_at)}</td>
                  <td><a href={`/${slug.get(w.invitation_id)}`} target="_blank" rel="noopener">/{slug.get(w.invitation_id)}</a></td>
                  <td><b>{w.name}</b><div className="muted">{w.attend}</div></td>
                  <td style={{ maxWidth: 420 }}>{w.message}</td>
                  <td>
                    <div className="acts2">
                      <form action={moderateWish}><input type="hidden" name="id" value={w.id} /><input type="hidden" name="do" value={w.hidden ? 'show' : 'hide'} />
                        <button className="btn" style={{ minHeight: 34 }}>{w.hidden ? 'Tampilkan' : 'Sembunyikan'}</button></form>
                      <form action={moderateWish}><input type="hidden" name="id" value={w.id} /><input type="hidden" name="do" value="delete" /><Confirm msg="Hapus ucapan ini selamanya?">Hapus</Confirm></form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data?.length && <p className="muted">Tidak ada ucapan.</p>}
        </div>
      </div>
    );
  }

  return (
    <main className="app" style={{ maxWidth: 1200 }}>
      <div className="top">
        <a className="logo" href="/" style={{ fontSize: 26 }}>Rangkai</a>
        <span className="row2"><span className="muted">{ctx.me.email}</span><a className="btn" href="/dashboard" style={{ minHeight: 40 }}>Dashboard</a></span>
      </div>
      <h1>Admin</h1>
      <nav className="tabs" aria-label="Bagian admin">
        {TABS.map(([k, n]) => <a key={k} href={`/admin?tab=${k}`} className={'tab' + (tab === k ? ' on' : '')} aria-current={tab === k ? 'page' : undefined}>{n}</a>)}
      </nav>
      {body}
    </main>
  );
}

function Search({ tab, q, ph }: { tab: string; q?: string; ph: string }) {
  return (
    <form className="row2" style={{ marginBottom: 12 }}>
      <input type="hidden" name="tab" value={tab} />
      <input name="q" defaultValue={q} placeholder={ph} style={{ maxWidth: 360 }} />
      <button className="btn">Cari</button>
      {q && <a className="muted" href={`/admin?tab=${tab}`}>hapus pencarian</a>}
    </form>
  );
}

function InvTable({ rows, email, actions }: { rows: Inv[]; email: Map<string, string>; actions?: boolean }) {
  if (!rows.length) return <p className="muted" style={{ marginTop: 8 }}>Tidak ada undangan.</p>;
  return (
    <div className="tbl" style={{ marginTop: 8 }}>
      <table>
        <thead><tr><th>Undangan</th><th>Pemilik</th><th>Acara</th><th>Paket</th><th>Status</th>{actions && <th>Aksi</th>}</tr></thead>
        <tbody>
          {rows.map((i) => (
            <tr key={i.id}>
              <td><a href={`/${i.slug}`} target="_blank" rel="noopener"><b>/{i.slug}</b></a><div className="muted">{i.data?.g1 || '…'} &amp; {i.data?.g2 || '…'}</div></td>
              <td className="muted">{email.get(i.owner) || '–'}<div>dibuat {d(i.created_at)}</div></td>
              <td>{d(i.data?.events?.[0]?.date)}</td>
              <td>{i.plan}{i.paid_until && <div className="muted">s.d. {d(i.paid_until)}</div>}</td>
              <td><span className={'pill' + (i.status === 'published' ? ' pub' : '')}>{i.status === 'published' ? 'Terbit' : 'Draf'}</span></td>
              {actions && (
                <td>
                  <div className="acts2">
                    <form action={setPlan} className="row2" style={{ gap: 4 }}>
                      <input type="hidden" name="id" value={i.id} />
                      <select name="plan" defaultValue={i.plan} style={{ minHeight: 34 }}><option value="lembar">Lembar</option><option value="premium">Premium</option><option value="eksklusif">Eksklusif</option></select>
                      <button className="btn" style={{ minHeight: 34 }}>Ubah</button>
                    </form>
                    <form action={setStatus}>
                      <input type="hidden" name="id" value={i.id} /><input type="hidden" name="status" value={i.status === 'published' ? 'draft' : 'published'} />
                      <button className="btn" style={{ minHeight: 34 }}>{i.status === 'published' ? 'Tarik' : 'Terbitkan'}</button>
                    </form>
                    <form action={deleteInvitation}>
                      <input type="hidden" name="id" value={i.id} />
                      <Confirm msg={`Hapus undangan /${i.slug} beserta semua foto, RSVP, dan daftar tamunya? Tidak bisa dibatalkan.`}>Hapus</Confirm>
                    </form>
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
