import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

export type PromoResult =
  | { ok: true; code: string; discount: number; total: number; resellerId: string | null; message: string }
  | { ok: false; message: string };

const rp = (n: number) => 'Rp' + n.toLocaleString('id-ID');
export const CODE_RE = /^[A-Z0-9]{4,24}$/;

/** Cek kode promo/reseller untuk paket & harga tertentu. Memakai klien service role. */
export async function resolvePromo(admin: SupabaseClient, raw: string, plan: string, price: number): Promise<PromoResult> {
  const code = raw.trim().toUpperCase();
  if (!CODE_RE.test(code)) return { ok: false, message: 'Kode tidak dikenal' };
  const { data: p } = await admin.from('promos').select('*, resellers(status)').eq('code', code).maybeSingle();
  if (!p || !p.active) return { ok: false, message: 'Kode tidak dikenal atau sudah tidak berlaku' };
  const now = Date.now();
  if (p.starts_at && new Date(p.starts_at).getTime() > now) return { ok: false, message: 'Kode belum berlaku' };
  if (p.ends_at && new Date(p.ends_at).getTime() < now) return { ok: false, message: 'Kode sudah kedaluwarsa' };
  if (p.max_uses && p.used >= p.max_uses) return { ok: false, message: 'Kuota kode ini sudah habis' };
  if (p.reseller_id && (p.resellers as { status?: string } | null)?.status !== 'active') return { ok: false, message: 'Kode reseller tidak aktif' };
  if (!(p.plans as string[]).includes(plan)) return { ok: false, message: `Kode ini tidak berlaku untuk paket ${plan}` };
  const discount = Math.min(price, p.kind === 'percent' ? Math.round((price * p.value) / 100) : p.value);
  const total = price - discount;
  return {
    ok: true,
    code,
    discount,
    total,
    resellerId: p.reseller_id,
    message: total === 0 ? `Kode ${code}: paket ${plan} gratis` : `Kode ${code}: hemat ${rp(discount)}, bayar ${rp(total)}`,
  };
}

/** Catat pemakaian kode & komisi reseller setelah pembayaran lunas. Aman dipanggil ulang. */
export async function settle(admin: SupabaseClient, pay: { order_id: string; plan: string; amount: number; promo_code: string | null }) {
  if (!pay.promo_code) return;
  const { data: p } = await admin.from('promos').select('code,used,reseller_id').eq('code', pay.promo_code).maybeSingle();
  if (!p) return;
  if (p.reseller_id) {
    const { data: r } = await admin.from('resellers').select('commission_pct').eq('id', p.reseller_id).maybeSingle();
    const amount = Math.round((pay.amount * (r?.commission_pct ?? 0)) / 100);
    const ins = await admin.from('commissions').insert({ order_id: pay.order_id, reseller_id: p.reseller_id, plan: pay.plan, sale: pay.amount, amount });
    if (ins.error) return; // sudah tercatat sebelumnya
  }
  await admin.from('promos').update({ used: p.used + 1 }).eq('code', p.code);
}
