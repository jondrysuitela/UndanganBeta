import { NextResponse, type NextRequest } from 'next/server';
import { createHash } from 'crypto';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { settle } from '@/lib/promo';

/** Notifikasi pembayaran Midtrans. Daftarkan URL ini di Midtrans: Settings > Payment > Notification URL. */
export async function POST(req: NextRequest) {
  const serverKey = process.env.MIDTRANS_SERVER_KEY;
  if (!serverKey) return NextResponse.json({ ok: false }, { status: 503 });
  const n = (await req.json().catch(() => ({}))) as Record<string, string>;
  const expected = createHash('sha512')
    .update(`${n.order_id}${n.status_code}${n.gross_amount}${serverKey}`)
    .digest('hex');
  if (!n.signature_key || n.signature_key !== expected) return NextResponse.json({ ok: false }, { status: 403 });

  const admin = supabaseAdmin();
  const { data: pay } = await admin.from('payments').select('*').eq('order_id', n.order_id).maybeSingle();
  if (!pay) return NextResponse.json({ ok: false }, { status: 404 });
  if (Math.round(Number(n.gross_amount)) !== pay.amount) return NextResponse.json({ ok: false }, { status: 400 });

  const st = n.transaction_status;
  const paid = st === 'settlement' || (st === 'capture' && n.fraud_status === 'accept');
  await admin.from('payments').update({ status: paid ? 'paid' : st, raw: n }).eq('order_id', n.order_id);
  if (paid && pay.status !== 'paid') {
    const until = new Date();
    until.setFullYear(until.getFullYear() + 1);
    await admin.from('invitations').update({ plan: pay.plan, paid_until: until.toISOString() }).eq('id', pay.invitation_id);
    await settle(admin, pay);
  }
  return NextResponse.json({ ok: true });
}
