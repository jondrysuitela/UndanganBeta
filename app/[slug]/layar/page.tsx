import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import Wall from './Wall';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Layar foto · Undangan Beta', robots: { index: false } };

export default async function LayarPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const sb = await supabaseServer();
  const { data } = await sb.from('invitations').select('id,slug,data').eq('slug', slug.toLowerCase()).maybeSingle();
  if (!data) notFound();
  const d = data.data as { g1?: string; g2?: string; order?: string };
  const [a, b] = d.order === 'wanita' ? [d.g2, d.g1] : [d.g1, d.g2];
  return <Wall invId={data.id} slug={data.slug} names={`${a || '…'} & ${b || '…'}`} />;
}
