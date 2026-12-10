import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

const STYLE: Record<string, string> = {
  formal: 'formal dan sopan, bahasa Indonesia baku',
  islami: 'bernuansa Islami (boleh salam dan doa singkat dalam istilah yang lazim), sopan',
  kristiani: 'bernuansa Kristiani, hangat dan sopan',
  santai: 'santai dan akrab seperti mengundang teman, tetap sopan, tanpa bahasa gaul berlebihan',
  puitis: 'puitis dan lembut, tidak berlebihan',
};
const FIELD: Record<string, string> = {
  open: 'kata pengantar undangan pernikahan (setelah salam pembuka), mengundang tamu hadir dan memberi doa restu, 2-3 kalimat, maksimal 420 karakter',
  close: 'kata penutup undangan pernikahan, berterima kasih atas kehadiran dan doa restu, 1-2 kalimat, maksimal 320 karakter',
};

/** Bantu tulis memakai Claude bila ANTHROPIC_API_KEY diisi. Tanpa kunci: 501, engine memakai template lokal. */
export async function POST(req: NextRequest) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return NextResponse.json({ message: 'AI belum diaktifkan' }, { status: 501 });
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user || auth.user.is_anonymous) return NextResponse.json({ message: 'Silakan masuk dulu' }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { field?: string; style?: string; a?: string; b?: string; cur?: string };
  const field = FIELD[b.field || ''];
  if (!field) return NextResponse.json({ message: 'Kolom tidak didukung' }, { status: 400 });
  const clean = (s?: string) => (s || '').replace(/[\r\n<>]/g, ' ').slice(0, 60);
  const prompt =
    `Tulis ${field} dengan gaya ${STYLE[b.style || ''] || STYLE.formal}. ` +
    `Nama panggilan mempelai: ${clean(b.a) || 'mempelai pria'} dan ${clean(b.b) || 'mempelai wanita'} (boleh dipakai, boleh tidak). ` +
    `Jangan mengutip ayat atau lirik lagu. Jangan memakai tanda kutip atau judul. Buat berbeda dari teks ini: "${(b.cur || '').slice(0, 300).replace(/"/g, "'")}". ` +
    'Balas hanya dengan teksnya saja.';
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5',
      max_tokens: 400,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!r.ok) return NextResponse.json({ message: 'AI sedang tidak tersedia' }, { status: 502 });
  const j = (await r.json()) as { content?: { type: string; text?: string }[] };
  const text = (j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('').trim().replace(/^["“]|["”]$/g, '');
  if (!text) return NextResponse.json({ message: 'AI tidak memberi jawaban' }, { status: 502 });
  return NextResponse.json({ text: text.slice(0, 600) });
}
