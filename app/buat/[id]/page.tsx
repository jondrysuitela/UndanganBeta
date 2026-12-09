import { notFound, redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import Engine from '@/components/Engine';
import type { Invitation } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function Builder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) redirect(`/login?next=/buat/${id}`);
  const { data } = await sb.from('invitations').select('*').eq('id', id).eq('owner', auth.user.id).maybeSingle();
  if (!data) notFound();
  return <Engine mode="builder" inv={data as Invitation} isOwner />;
}
