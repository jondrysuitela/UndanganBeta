import { notFound, redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import type { Invitation } from '@/lib/types';
import PhotoManager from './PhotoManager';

export const dynamic = 'force-dynamic';

export default async function FotoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user || auth.user.is_anonymous) redirect(`/login?next=/dashboard/${id}/foto`);
  const { data } = await sb.from('invitations').select('*').eq('id', id).eq('owner', auth.user.id).maybeSingle();
  if (!data) notFound();
  const inv = data as Invitation;
  const d = inv.data as { g1?: string; g2?: string };
  return (
    <main className="app" style={{ maxWidth: 1200 }}>
      <div className="top">
        <a className="logo" href="/dashboard" style={{ fontSize: 26 }}>Rangkai</a>
        <a className="btn" href="/dashboard" style={{ minHeight: 40 }}>Kembali</a>
      </div>
      <h1>Foto kamera tamu</h1>
      <p className="muted" style={{ marginBottom: 20 }}>{d.g1 || '…'} &amp; {d.g2 || '…'} · /{inv.slug}</p>
      <PhotoManager invId={inv.id} slug={inv.slug} revealAt={inv.reveal_at} plan={inv.plan} />
    </main>
  );
}
