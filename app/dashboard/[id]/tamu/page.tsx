import { notFound, redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import type { Invitation } from '@/lib/types';
import GuestManager from './GuestManager';

export const dynamic = 'force-dynamic';

export default async function TamuPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user || auth.user.is_anonymous) redirect(`/login?next=/dashboard/${id}/tamu`);
  const { data } = await sb.from('invitations').select('*').eq('id', id).eq('owner', auth.user.id).maybeSingle();
  if (!data) notFound();
  const inv = data as Invitation;
  const d = inv.data as { g1?: string; g2?: string; wa?: string; wish?: { id: string; n: string; p?: string }[] };
  return (
    <main className="app">
      <div className="top">
        <a className="logo" href="/dashboard" style={{ fontSize: 26 }}>Rangkai</a>
        <a className="btn" href="/dashboard" style={{ minHeight: 40 }}>Kembali</a>
      </div>
      <h1>Tamu &amp; check-in</h1>
      <p className="muted" style={{ marginBottom: 20 }}>
        {d.g1 || '…'} &amp; {d.g2 || '…'} · /{inv.slug}
        {inv.status !== 'published' && ' · belum terbit: link tamu baru bisa dibuka setelah diterbitkan'}
      </p>
      <GuestManager invId={inv.id} slug={inv.slug} waTpl={d.wa || ''} wishItems={(d.wish || []).filter((w) => w.n)} />
    </main>
  );
}
