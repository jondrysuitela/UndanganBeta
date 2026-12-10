import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import Scanner from './Scanner';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Penerima tamu · Undangan Beta', robots: { index: false } };

export default async function ScanPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const sb = await supabaseServer();
  const { data } = await sb.from('invitations').select('id,slug,data').eq('slug', slug.toLowerCase()).maybeSingle();
  if (!data) notFound();
  const d = data.data as { g1?: string; g2?: string };
  return <Scanner invId={data.id} title={`${d.g1 || '…'} & ${d.g2 || '…'}`} />;
}
