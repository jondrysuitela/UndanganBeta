import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { PRICES } from '@/lib/types';

const RANK = { lembar: 0, premium: 1, eksklusif: 2 } as const;

export async function POST(req: NextRequest) {
  const { invitationId, plan } = (await req.json().catch(() => ({}))) as { invitationId?: string; plan?: string };
  if (plan !== 'premium' && plan !== 'eksklusif') return NextResponse.json({ message: 'Paket tidak dikenal' }, { status: 400 });

  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user || auth.user.is_anonymous) return NextResponse.json({ message: 'Silakan masuk dulu' }, { status: 401 });
  const { data: inv } = await sb.from('invitations').select('id,slug,plan,owner').eq('id', invitationId || '').maybeSingle();
  if (!inv || inv.owner !== auth.user.id) return NextResponse.json({ message: 'Undangan tidak ditemukan' }, { status: 404 });
  if (RANK[inv.plan as keyof typeof RANK] >= RANK[plan]) return NextResponse.json({ message: 'Paket ini sudah aktif' });

  const serverKey = process.env.MIDTRANS_SERVER_KEY;
  if (!serverKey) {
    return NextResponse.json({
      message: 'Pembayaran otomatis belum aktif. Hubungi admin Rangkai untuk mengaktifkan paket.',
    });
  }

  // Selisih harga bila naik dari Premium ke Eksklusif
  const amount = PRICES[plan] - (inv.plan === 'premium' && plan === 'eksklusif' ? PRICES.premium : 0);
  const orderId = `RK-${inv.id.slice(0, 8)}-${Date.now()}`;
  const admin = supabaseAdmin();
  const ins = await admin.from('payments').insert({
    order_id: orderId, invitation_id: inv.id, owner: auth.user.id, plan, amount, status: 'pending',
  });
  if (ins.error) return NextResponse.json({ message: ins.error.message }, { status: 500 });

  const base = process.env.MIDTRANS_IS_PRODUCTION === 'true' ? 'https://app.midtrans.com' : 'https://app.sandbox.midtrans.com';
  const site = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin;
  const res = await fetch(`${base}/snap/v1/transactions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      authorization: 'Basic ' + Buffer.from(serverKey + ':').toString('base64'),
    },
    body: JSON.stringify({
      transaction_details: { order_id: orderId, gross_amount: amount },
      item_details: [{ id: plan, price: amount, quantity: 1, name: `Rangkai ${plan} - ${inv.slug}`.slice(0, 50) }],
      customer_details: { email: auth.user.email },
      callbacks: { finish: `${site}/dashboard?bayar=selesai` },
    }),
  });
  const json = (await res.json().catch(() => ({}))) as { redirect_url?: string; error_messages?: string[] };
  if (!res.ok || !json.redirect_url) {
    return NextResponse.json({ message: json.error_messages?.join(', ') || 'Midtrans menolak permintaan' }, { status: 502 });
  }
  return NextResponse.json({ url: json.redirect_url });
}
