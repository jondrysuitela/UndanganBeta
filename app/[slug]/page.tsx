import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import Engine from '@/components/Engine';
import GuestTicket from '@/components/GuestTicket';
import type { Invitation } from '@/lib/types';

export const dynamic = 'force-dynamic';

async function load(slug: string) {
  const sb = await supabaseServer();
  const { data } = await sb.from('invitations').select('*').eq('slug', slug.toLowerCase()).maybeSingle();
  const { data: auth } = await sb.auth.getUser();
  return { inv: data as Invitation | null, uid: auth.user?.id };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const { inv } = await load(slug);
  if (!inv) return { title: 'Undangan tidak ditemukan' };
  const d = inv.data as { g1?: string; g2?: string; order?: string; txt?: { open?: string } };
  const [a, b] = d.order === 'wanita' ? [d.g2, d.g1] : [d.g1, d.g2];
  const title = `Undangan Pernikahan ${a || ''} & ${b || ''}`;
  return { title, description: d.txt?.open?.slice(0, 160), robots: { index: false }, openGraph: { title } };
}

export default async function Guest({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { inv, uid } = await load(slug);
  if (!inv) notFound();
  const isOwner = !!uid && uid === inv.owner;
  if (inv.status !== 'published' && !isOwner) notFound();
  const d = inv.data as { g1?: string; g2?: string };
  return (
    <>
      <Engine mode="guest" inv={inv} isOwner={isOwner} />
      <GuestTicket couple={`${d.g1 || ''} & ${d.g2 || ''}`} />
    </>
  );
}
