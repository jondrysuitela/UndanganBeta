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
  return { admin, me: data.user };
}
const s = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const done = () => revalidatePath('/admin', 'page');

export async function setPlan(f: FormData) {
  const { admin, me } = await requireAdmin();
  const plan = s(f, 'plan');
  if (!['lembar', 'premium', 'eksklusif'].includes(plan)) return;
  const id = s(f, 'id');
  const until = new Date();
  until.setFullYear(until.getFullYear() + 1);
  const q = admin.from('invitations').update({ plan, paid_until: plan === 'lembar' ? null : until.toISOString() });
  const { data, error } = await (id ? q.eq('id', id) : q.eq('slug', s(f, 'slug').toLowerCase())).select('id,owner').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Undangan tidak ditemukan');
  if (plan !== 'lembar' && f.get('record')) {
    await admin.from('payments').insert({
      order_id: `MANUAL-${data.id.slice(0, 8)}-${Date.now()}`, invitation_id: data.id, owner: data.owner, plan,
      amount: parseInt(s(f, 'amount') || '0', 10) || 0, status: 'paid', raw: { manual: true, by: me.email },
    });
  }
  done();
}
export async function setStatus(f: FormData) {
  const { admin } = await requireAdmin();
  const st = s(f, 'status');
  if (!['draft', 'published'].includes(st)) return;
  await admin.from('invitations').update({ status: st }).eq('id', s(f, 'id'));
  done();
}
export async function deleteInvitation(f: FormData) {
  const { admin } = await requireAdmin();
  const id = s(f, 'id');
  // hapus file foto tamu di storage dulu
  const { data: ph } = await admin.from('photos').select('path').eq('invitation_id', id);
  const paths = (ph || []).map((p) => p.path);
  for (let i = 0; i < paths.length; i += 100) await admin.storage.from('photos').remove(paths.slice(i, i + 100));
  await admin.from('invitations').delete().eq('id', id);
  done();
}
export async function setAdmin(f: FormData) {
  const { admin, me } = await requireAdmin();
  const uid = s(f, 'uid');
  if (s(f, 'on') === '1') await admin.from('admins').upsert({ user_id: uid });
  else if (uid !== me.id) await admin.from('admins').delete().eq('user_id', uid);
  done();
}
export async function createPromo(f: FormData) {
  const { admin } = await requireAdmin();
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
  const { admin } = await requireAdmin();
  await admin.from('promos').update({ active: s(f, 'active') === '1' }).eq('code', s(f, 'code'));
  done();
}
export async function deletePromo(f: FormData) {
  const { admin } = await requireAdmin();
  await admin.from('promos').delete().eq('code', s(f, 'code'));
  done();
}
export async function moderateWish(f: FormData) {
  const { admin } = await requireAdmin();
  const id = s(f, 'id');
  if (s(f, 'do') === 'delete') await admin.from('wishes').delete().eq('id', id);
  else await admin.from('wishes').update({ hidden: s(f, 'do') === 'hide' }).eq('id', id);
  done();
}
