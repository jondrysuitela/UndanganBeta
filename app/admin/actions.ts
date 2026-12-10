'use server';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

/** Setiap aksi admin memeriksa ulang bahwa pemanggil ada di tabel admins. */
export async function requireAdmin() {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user || data.user.is_anonymous) throw new Error('Tidak diizinkan');
  const admin = supabaseAdmin();
  const { data: a } = await admin.from('admins').select('user_id').eq('user_id', data.user.id).maybeSingle();
  if (!a) throw new Error('Tidak diizinkan');
  return admin;
}
const s = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const done = () => revalidatePath('/admin');

export async function approveReseller(f: FormData) {
  const admin = await requireAdmin();
  const id = s(f, 'id');
  const pct = Math.max(0, Math.min(60, parseInt(s(f, 'pct') || '20', 10)));
  const disc = Math.max(1, Math.min(50, parseInt(s(f, 'disc') || '10', 10)));
  const { data: r, error } = await admin.from('resellers').update({ status: 'active', commission_pct: pct }).eq('id', id).select('code').single();
  if (error) throw error;
  const up = await admin.from('promos').upsert({ code: r.code, kind: 'percent', value: disc, reseller_id: id, active: true, note: 'kode reseller' });
  if (up.error) throw up.error;
  done();
}
export async function suspendReseller(f: FormData) {
  const admin = await requireAdmin();
  const id = s(f, 'id');
  await admin.from('resellers').update({ status: 'suspended' }).eq('id', id);
  await admin.from('promos').update({ active: false }).eq('reseller_id', id);
  done();
}
export async function createPromo(f: FormData) {
  const admin = await requireAdmin();
  const code = s(f, 'code').toUpperCase();
  const kind = s(f, 'kind') === 'amount' ? 'amount' : 'percent';
  const value = parseInt(s(f, 'value'), 10);
  const max = parseInt(s(f, 'max'), 10);
  const plans = ['premium', 'eksklusif'].filter((p) => f.get('plan_' + p));
  const ends = s(f, 'ends');
  const { error } = await admin.from('promos').insert({
    code, kind, value, plans: plans.length ? plans : ['premium', 'eksklusif'],
    max_uses: max > 0 ? max : null, ends_at: ends ? new Date(ends + 'T23:59:59+09:00').toISOString() : null, note: s(f, 'note') || null,
  });
  if (error) throw new Error(error.code === '23505' ? 'Kode sudah ada' : error.message);
  done();
}
export async function togglePromo(f: FormData) {
  const admin = await requireAdmin();
  await admin.from('promos').update({ active: s(f, 'active') === '1' }).eq('code', s(f, 'code'));
  done();
}
export async function setCommission(f: FormData) {
  const admin = await requireAdmin();
  const st = s(f, 'status');
  if (!['approved', 'paid', 'void'].includes(st)) return;
  await admin.from('commissions').update({ status: st, paid_at: st === 'paid' ? new Date().toISOString() : null }).eq('order_id', s(f, 'order'));
  done();
}
export async function setPlan(f: FormData) {
  const admin = await requireAdmin();
  const plan = s(f, 'plan');
  if (!['lembar', 'premium', 'eksklusif'].includes(plan)) return;
  const until = new Date();
  until.setFullYear(until.getFullYear() + 1);
  const { error, count } = await admin.from('invitations')
    .update({ plan, paid_until: plan === 'lembar' ? null : until.toISOString() }, { count: 'exact' })
    .eq('slug', s(f, 'slug').toLowerCase());
  if (error) throw error;
  if (!count) throw new Error('Slug tidak ditemukan');
  done();
}
