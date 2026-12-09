# Rangkai: undangan digital dengan kamera tamu

Aplikasi Next.js 15 + Supabase. Pemesan masuk dengan email atau Google, membuat undangan sendiri lewat panel 10 langkah, lalu membagikan link `domainanda.id/nama-pasangan?to=Nama Tamu`. Tamu membuka undangan, mengisi RSVP, dan memotret dengan kamera tamu langsung dari browser.

## Isi proyek

| Bagian | Lokasi |
|---|---|
| Landing, katalog tema, harga | `/` (mode `studio`) |
| Masuk (link email / Google) | `/login`, `/auth/callback`, `/logout` |
| Daftar undangan pemesan | `/dashboard` |
| Panel pendaftaran 10 langkah | `/buat/[id]` (mode `builder`) |
| Undangan publik + kamera tamu | `/[slug]` dan `/[slug]#kamera` (mode `guest`) |
| Pembayaran Midtrans | `/api/checkout`, `/api/midtrans` (webhook) |
| Skema database, RLS, storage | `supabase/schema.sql` |
| Engine tampilan (tema, animasi, parallax, partikel, musik, kamera) | `public/rangkai/engine.js`, `public/rangkai/rangkai.css`, `lib/shell.ts` |
| Jembatan engine ↔ Supabase | `components/adapter.ts`, `components/Engine.tsx` |

## 1. Siapkan Supabase

1. Buat proyek di supabase.com (region Singapore paling dekat untuk Indonesia).
2. Buka **SQL Editor**, tempel seluruh isi `supabase/schema.sql`, lalu jalankan. File ini aman dijalankan ulang.
3. **Authentication → Sign In / Providers**:
   - Aktifkan **Email** (magic link).
   - Aktifkan **Allow anonymous sign-ins**. Ini wajib: setiap tamu mendapat sesi anonim agar jatah jepretan dan RSVP-nya terhitung per orang.
   - Opsional: aktifkan **Google** dan isi Client ID/Secret.
4. **Authentication → URL Configuration**: isi *Site URL* dengan domain Anda, dan tambahkan `https://domainanda.id/auth/callback` ke *Redirect URLs* (tambahkan juga `http://localhost:3000/auth/callback` untuk pengembangan).
5. Disarankan: aktifkan CAPTCHA (Turnstile) untuk sign-in anonim agar tidak disalahgunakan bot.

## 2. Jalankan di komputer

```bash
cp .env.example .env.local   # isi kunci Supabase
npm install
npm run dev                  # http://localhost:3000
```

Kamera langsung butuh HTTPS. Di `localhost` browser tetap mengizinkan. Untuk mencoba di HP dalam satu jaringan, pakai tunnel HTTPS (misalnya `cloudflared tunnel --url http://localhost:3000`).

## 3. Deploy ke Vercel

1. Unggah folder ini ke GitHub, lalu impor di vercel.com.
2. Isi Environment Variables sama seperti `.env.example`. `SUPABASE_SERVICE_ROLE_KEY` dan `MIDTRANS_SERVER_KEY` hanya untuk server.
3. Hubungkan domain Anda. Vercel otomatis memasang HTTPS, jadi kamera tamu langsung aktif.

## 4. Pembayaran

- **Tanpa Midtrans** (`MIDTRANS_SERVER_KEY` kosong): tombol paket menampilkan pesan untuk menghubungi admin. Admin menaikkan paket lewat Supabase → Table Editor → `invitations` → kolom `plan` (`premium` / `eksklusif`) dan `paid_until`.
- **Dengan Midtrans**: isi `MIDTRANS_SERVER_KEY` (pakai kunci Sandbox dulu), lalu di dashboard Midtrans isi *Payment Notification URL* dengan `https://domainanda.id/api/midtrans`. Paket naik otomatis setelah status `settlement`. Naik dari Premium ke Eksklusif hanya membayar selisih.

Pemesan tidak bisa mengubah paketnya sendiri: trigger database mengembalikan kolom `plan` dan `paid_until` bila diubah dari luar service role.

## Keamanan data (sudah diuji dengan PostgreSQL 16)

- Undangan draf hanya terlihat pemiliknya. Undangan terbit bisa dibaca publik.
- Tamu anonim tidak bisa membuat undangan atau mengunggah ke folder media.
- Jatah jepretan dihitung di database: `min(pengaturan pengantin, 10 untuk Premium / 27 untuk Eksklusif)`. Paket Lembar tidak bisa menerima foto.
- Sebelum waktu pengungkapan, tamu hanya melihat fotonya sendiri. Pemilik selalu melihat semua. Setelah `reveal_at` lewat, semua tamu melihat semua foto yang tidak disembunyikan.
- File foto tamu ada di bucket privat `photos` dan dibuka lewat signed URL 1 jam, mengikuti aturan yang sama.

## Mengubah tampilan

Prototipe asli satu file ada di `prototype/index.html`. Setelah mengubahnya, jalankan:

```bash
python3 scripts/extract-engine.py prototype/index.html
```

Skrip ini menghasilkan ulang `public/rangkai/engine.js`, `public/rangkai/rangkai.css`, dan `lib/shell.ts`, sekaligus memasang penghubung ke Supabase. Naikkan `ENGINE_VERSION` di `components/Engine.tsx` agar cache browser diperbarui.

## Yang belum ada (langkah berikutnya)

- Moderasi foto dan ucapan dari dashboard (kolom `hidden` sudah tersedia di database).
- Unduh semua foto kamera tamu dalam satu ZIP.
- Buku tamu dengan QR check-in di venue.
- Statistik jumlah pembuka undangan.
- Domain kustom per pasangan untuk paket Eksklusif.
