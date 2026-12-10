import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { PRICES } from '@/lib/types';
import { resolvePromo } from '@/lib/promo';

/** Pratinjau kode promo sebelum bayar. */
export async function POST(req: NextRequest) {
  const { code, plan, invitationId } = (await req.json().catch(() => ({}))) as { code?: string; plan?: string; invitationId?: string };
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user || auth.user.is_anonymous) return NextResponse.json({ ok: false, message: 'Silakan masuk dulu' }, { status: 401 });
  const p = plan === 'eksklusif' ? 'eksklusif' : 'premium';
  let price = PRICES[p];
  if (invitationId && p === 'eksklusif') {
    const { data: inv } = await sb.from('invitations').select('plan').eq('id', invitationId).maybeSingle();
    if (inv?.plan === 'premium') price -= PRICES.premium;
  }
  const r = await resolvePromo(supabaseAdmin(), code || '', p, price);
  return NextResponse.json(r);
}
