import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import type { Invitation } from '@/lib/types';
import NewInvite from './NewInvite';

export const dynamic = 'force-dynamic';

const PLAN_LABEL = { lembar: 'Lembar', premium: 'Premium', eksklusif: 'Eksklusif' } as const;

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ theme?: string; bayar?: string }> }) {
  const sp = await searchParams;
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user || auth.user.is_anonymous) redirect('/login?next=/dashboard');
  const { data } = await sb
    .from('invitations')
    .select('*')
    .eq('owner', auth.user.id)
    .order('created_at', { ascending: false });
  const list = (data || []) as Invitation[];
  const { data: isAdmin } = await sb.from('admins').select('user_id').eq('user_id', auth.user.id).maybeSingle();

  return (
    <main className="app">
      <div className="top">
        <a className="logo" href="/" style={{ fontSize: 26 }}>Rangkai</a>
        <form action="/logout" method="post" className="row2">
          {isAdmin && <a className="btn" href="/admin" style={{ minHeight: 40 }}>Admin</a>}
          <span className="muted">{auth.user.email}</span>
          <button className="btn" style={{ minHeight: 40 }}>Keluar</button>
        </form>
      </div>
      <h1>Undangan saya</h1>
      {sp.bayar === 'selesai' && (
        <p className="card2">Terima kasih. Paket akan aktif otomatis begitu pembayaran dikonfirmasi, biasanya dalam beberapa menit.</p>
      )}
      <NewInvite theme={sp.theme || ''} first={!list.length} />
      {list.map((inv) => {
        const d = inv.data as { g1?: string; g2?: string; events?: { date?: string }[] };
        const names = d.g1 || d.g2 ? `${d.g1 || '…'} & ${d.g2 || '…'}` : 'Undangan baru';
        const date = d.events?.[0]?.date;
        return (
          <div key={inv.id} className="card2">
            <div className="row2" style={{ justifyContent: 'space-between' }}>
              <div className="grow">
                <b style={{ fontSize: 20 }}>{names}</b>
                <div className="muted">
                  /{inv.slug}
                  {date ? ` · ${new Date(date).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}
                </div>
                <div className="row2" style={{ marginTop: 8, gap: 6 }}>
                  <span className={'pill' + (inv.status === 'published' ? ' pub' : '')}>
                    {inv.status === 'published' ? 'Terbit' : 'Draf'}
                  </span>
                  <span className="pill">{PLAN_LABEL[inv.plan]}</span>
                  {inv.paid_until && (
                    <span className="muted">aktif s.d. {new Date(inv.paid_until).toLocaleDateString('id-ID')}</span>
                  )}
                </div>
              </div>
              <div className="acts2">
                <a className="btn fill" href={`/buat/${inv.id}`}>Edit</a>
                <a className="btn" href={`/${inv.slug}`} target="_blank" rel="noopener">Lihat</a>
                <a className="btn" href={`/dashboard/${inv.id}/tamu`}>Tamu &amp; check-in</a>
                <a className="btn" href={`/dashboard/${inv.id}/foto`}>Foto tamu</a>
              </div>
            </div>
          </div>
        );
      })}
    </main>
  );
}
