-- =========================================================
-- Rangkai: skema database Supabase
-- Jalankan seluruh file ini di Supabase > SQL Editor.
-- Aman dijalankan ulang (idempotent) untuk tabel & policy.
-- =========================================================

create extension if not exists pgcrypto;

-- ---------- Undangan ----------
create table if not exists public.invitations (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid not null references auth.users(id) on delete cascade,
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
  data        jsonb not null default '{}'::jsonb,   -- semua isian builder
  plan        text not null default 'lembar' check (plan in ('lembar','premium','eksklusif')),
  status      text not null default 'draft' check (status in ('draft','published')),
  reveal_at   timestamptz,                          -- kapan foto kamera tamu terbuka
  paid_until  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists invitations_owner_idx on public.invitations(owner);

-- slug yang tidak boleh dipakai (bentrok dengan halaman aplikasi)
create or replace function public.slug_reserved(s text) returns boolean
language sql immutable set search_path = public as $$
  select s = any (array['login','logout','dashboard','buat','auth','api','tema','harga','admin','kamera','_next','favicon.ico','rangkai','reseller','mitra','promo'])
$$;
alter table public.invitations drop constraint if exists invitations_slug_not_reserved;
alter table public.invitations add constraint invitations_slug_not_reserved check (not public.slug_reserved(slug));

-- pemilik tidak boleh mengubah paket/masa aktif sendiri: hanya service role (webhook) atau admin
create or replace function public.guard_invitation_update() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.role() is distinct from 'service_role' and current_user not in ('postgres','supabase_admin','service_role') then
    new.plan := old.plan;
    new.paid_until := old.paid_until;
    new.owner := old.owner;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists invitations_guard on public.invitations;
create trigger invitations_guard before update on public.invitations
for each row execute function public.guard_invitation_update();

create or replace function public.guard_invitation_insert() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.role() is distinct from 'service_role' and current_user not in ('postgres','supabase_admin','service_role') then
    new.plan := 'lembar';
    new.paid_until := null;
    new.owner := auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists invitations_guard_ins on public.invitations;
create trigger invitations_guard_ins before insert on public.invitations
for each row execute function public.guard_invitation_insert();

alter table public.invitations enable row level security;
drop policy if exists "inv: publik baca yang terbit" on public.invitations;
create policy "inv: publik baca yang terbit" on public.invitations
  for select using (status = 'published' or owner = auth.uid());
drop policy if exists "inv: pemilik buat" on public.invitations;
create policy "inv: pemilik buat" on public.invitations
  for insert with check (owner = auth.uid() and coalesce((auth.jwt()->>'is_anonymous')::boolean,false) = false);
drop policy if exists "inv: pemilik ubah" on public.invitations;
create policy "inv: pemilik ubah" on public.invitations
  for update using (owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists "inv: pemilik hapus" on public.invitations;
create policy "inv: pemilik hapus" on public.invitations
  for delete using (owner = auth.uid());

-- batas jepretan per tamu menurut paket + pengaturan pengantin
create or replace function public.shot_limit(inv public.invitations) returns int
language sql stable set search_path = public as $$
  select least(
    coalesce(nullif(inv.data->'cam'->>'shots','')::int, 10),
    case inv.plan when 'eksklusif' then 27 when 'premium' then 10 else 0 end)
$$;

-- ---------- Ucapan & RSVP ----------
create table if not exists public.wishes (
  id            uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.invitations(id) on delete cascade,
  author        uuid not null default auth.uid(),
  name          text not null check (char_length(name) between 1 and 40),
  attend        text not null default 'Hadir' check (attend in ('Hadir','Belum pasti','Tidak hadir')),
  people        text,
  message       text check (char_length(message) <= 400),
  hidden        boolean not null default false,
  created_at    timestamptz not null default now()
);
create index if not exists wishes_inv_idx on public.wishes(invitation_id, created_at desc);
alter table public.wishes enable row level security;
drop policy if exists "wish: baca" on public.wishes;
create policy "wish: baca" on public.wishes for select using (
  exists (select 1 from public.invitations i where i.id = invitation_id
          and (i.owner = auth.uid() or (i.status = 'published' and not hidden))));
drop policy if exists "wish: tulis" on public.wishes;
create policy "wish: tulis" on public.wishes for insert with check (
  author = auth.uid() and exists (select 1 from public.invitations i where i.id = invitation_id and i.status = 'published'));
drop policy if exists "wish: pemilik moderasi" on public.wishes;
create policy "wish: pemilik moderasi" on public.wishes for update using (
  exists (select 1 from public.invitations i where i.id = invitation_id and i.owner = auth.uid()));
drop policy if exists "wish: pemilik hapus" on public.wishes;
create policy "wish: pemilik hapus" on public.wishes for delete using (
  exists (select 1 from public.invitations i where i.id = invitation_id and i.owner = auth.uid()));

-- ---------- Foto kamera tamu ----------
create table if not exists public.photos (
  id            uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.invitations(id) on delete cascade,
  guest         uuid not null default auth.uid(),
  guest_name    text not null check (char_length(guest_name) between 1 and 40),
  path          text not null,                        -- path di bucket "photos"
  hidden        boolean not null default false,       -- disembunyikan pengantin
  created_at    timestamptz not null default now()
);
create index if not exists photos_inv_idx on public.photos(invitation_id, created_at desc);
alter table public.photos enable row level security;

-- fungsi cek-visibilitas di skema privat (tidak terbuka lewat API)
create schema if not exists private;
grant usage on schema private to anon, authenticated;
create or replace function private.photo_visible(inv_id uuid, guest_id uuid, is_hidden boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.invitations i where i.id = inv_id and (
      i.owner = auth.uid()
      or guest_id = auth.uid()
      or (i.status = 'published' and not is_hidden and (i.reveal_at is null or i.reveal_at <= now()))
    ))
$$;
revoke all on function private.photo_visible(uuid, uuid, boolean) from public;
grant execute on function private.photo_visible(uuid, uuid, boolean) to anon, authenticated;
drop policy if exists "foto: baca" on public.photos;
create policy "foto: baca" on public.photos for select using (private.photo_visible(invitation_id, guest, hidden));
drop function if exists public.photo_visible(uuid, uuid, boolean);

drop policy if exists "foto: tamu unggah" on public.photos;
create policy "foto: tamu unggah" on public.photos for insert with check (
  guest = auth.uid() and exists (
    select 1 from public.invitations i where i.id = invitation_id and i.status = 'published'
      and coalesce((i.data->'feat'->>'camera')::int, 0) = 1
      and (select count(*) from public.photos p where p.invitation_id = i.id and p.guest = auth.uid()) < public.shot_limit(i)));
drop policy if exists "foto: pemilik moderasi" on public.photos;
create policy "foto: pemilik moderasi" on public.photos for update using (
  exists (select 1 from public.invitations i where i.id = invitation_id and i.owner = auth.uid()));
drop policy if exists "foto: pemilik hapus" on public.photos;
create policy "foto: pemilik hapus" on public.photos for delete using (
  exists (select 1 from public.invitations i where i.id = invitation_id and i.owner = auth.uid()));

-- ---------- Pembayaran ----------
create table if not exists public.payments (
  order_id      text primary key,
  invitation_id uuid not null references public.invitations(id) on delete cascade,
  owner         uuid not null references auth.users(id) on delete cascade,
  plan          text not null check (plan in ('premium','eksklusif')),
  amount        int not null,
  status        text not null default 'pending',
  raw           jsonb,
  created_at    timestamptz not null default now()
);
alter table public.payments enable row level security;
drop policy if exists "bayar: pemilik baca" on public.payments;
create policy "bayar: pemilik baca" on public.payments for select using (owner = auth.uid());
-- insert/update hanya lewat service role (route /api/checkout dan webhook)

-- ---------- Storage ----------
insert into storage.buckets (id, name, public) values ('media', 'media', true)
  on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit) values ('photos', 'photos', false, 8388608)
  on conflict (id) do nothing;

-- media: foto mempelai, galeri, QRIS, lagu. Path: <uid>/<nama-file>. Publik dibaca.
drop policy if exists "media: pemilik tulis" on storage.objects;
create policy "media: pemilik tulis" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text
              and coalesce((auth.jwt()->>'is_anonymous')::boolean,false) = false);
drop policy if exists "media: pemilik hapus" on storage.objects;
create policy "media: pemilik hapus" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);

-- photos: kamera tamu. Path: <invitation_id>/<uid tamu>/<file>.jpg
drop policy if exists "photos: tamu unggah" on storage.objects;
create policy "photos: tamu unggah" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[2] = auth.uid()::text
    and exists (select 1 from public.invitations i where i.id::text = (storage.foldername(name))[1] and i.status = 'published'));
drop policy if exists "photos: baca sesuai pengungkapan" on storage.objects;
create policy "photos: baca sesuai pengungkapan" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and exists (
    select 1 from public.photos p where p.path = name and private.photo_visible(p.invitation_id, p.guest, p.hidden)));
drop policy if exists "photos: pemilik hapus" on storage.objects;
create policy "photos: pemilik hapus" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and exists (
    select 1 from public.invitations i where i.id::text = (storage.foldername(name))[1] and i.owner = auth.uid()));
-- ---------- Tahap 1: daftar tamu, QR check-in, statistik ----------
-- Daftar tamu milik pengantin. code = isi QR & bagian link (?g=code)
create table if not exists public.guests (
  id            uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.invitations(id) on delete cascade,
  code          text not null default substr(replace(gen_random_uuid()::text,'-',''),1,10),
  name          text not null check (char_length(name) between 1 and 60),
  grp           text check (char_length(grp) <= 30),
  seats         int not null default 2 check (seats between 1 and 20),
  phone         text check (char_length(phone) <= 20),
  created_at    timestamptz not null default now(),
  unique (invitation_id, code)
);
create index if not exists guests_inv_idx on public.guests(invitation_id, created_at);

-- kunci rahasia link penerima tamu (hanya pengantin yang bisa membaca)
create table if not exists public.checkin_keys (
  invitation_id uuid primary key references public.invitations(id) on delete cascade,
  key           text not null default replace(gen_random_uuid()::text,'-','')
);

-- perangkat penerima tamu yang sudah memasukkan kunci yang benar
create table if not exists public.ushers (
  invitation_id uuid not null references public.invitations(id) on delete cascade,
  uid           uuid not null default auth.uid(),
  key           text not null,
  name          text check (char_length(name) <= 40),
  created_at    timestamptz not null default now(),
  primary key (invitation_id, uid)
);

create table if not exists public.checkins (
  id            uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.invitations(id) on delete cascade,
  guest_id      uuid references public.guests(id) on delete cascade,
  walkin_name   text check (char_length(walkin_name) <= 60),
  people        int not null default 1 check (people between 1 and 20),
  by_uid        uuid not null default auth.uid(),
  created_at    timestamptz not null default now(),
  check (guest_id is not null or walkin_name is not null)
);
create unique index if not exists checkins_once on public.checkins(guest_id) where guest_id is not null;
create index if not exists checkins_inv_idx on public.checkins(invitation_id, created_at desc);

-- kunjungan undangan (satu baris per perangkat per undangan)
create table if not exists public.opens (
  invitation_id uuid not null references public.invitations(id) on delete cascade,
  visitor       uuid not null default auth.uid(),
  guest_code    text check (char_length(guest_code) <= 20),
  created_at    timestamptz not null default now(),
  primary key (invitation_id, visitor)
);

-- fungsi bantu di skema privat (tidak terbuka lewat API)
create or replace function private.is_owner(inv_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.invitations i where i.id = inv_id and i.owner = auth.uid())
$$;
create or replace function private.key_ok(inv_id uuid, k text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.checkin_keys c where c.invitation_id = inv_id and c.key = k)
$$;
create or replace function private.is_usher(inv_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ushers u join public.checkin_keys c using (invitation_id)
                 where u.invitation_id = inv_id and u.uid = auth.uid() and u.key = c.key)
$$;
revoke all on function private.is_owner(uuid), private.key_ok(uuid,text), private.is_usher(uuid) from public;
grant execute on function private.is_owner(uuid), private.key_ok(uuid,text), private.is_usher(uuid) to anon, authenticated;

alter table public.guests enable row level security;
drop policy if exists "tamu: pemilik kelola" on public.guests;
create policy "tamu: pemilik kelola" on public.guests for all
  using (private.is_owner(invitation_id)) with check (private.is_owner(invitation_id));
drop policy if exists "tamu: penerima baca" on public.guests;
create policy "tamu: penerima baca" on public.guests for select using (private.is_usher(invitation_id));

alter table public.checkin_keys enable row level security;
drop policy if exists "kunci: pemilik" on public.checkin_keys;
create policy "kunci: pemilik" on public.checkin_keys for all
  using (private.is_owner(invitation_id)) with check (private.is_owner(invitation_id));

alter table public.ushers enable row level security;
drop policy if exists "penerima: daftar dengan kunci" on public.ushers;
create policy "penerima: daftar dengan kunci" on public.ushers for insert
  with check (uid = auth.uid() and private.key_ok(invitation_id, key));
drop policy if exists "penerima: baca" on public.ushers;
create policy "penerima: baca" on public.ushers for select using (uid = auth.uid() or private.is_owner(invitation_id));
drop policy if exists "penerima: pemilik hapus" on public.ushers;
create policy "penerima: pemilik hapus" on public.ushers for delete using (private.is_owner(invitation_id));

alter table public.checkins enable row level security;
drop policy if exists "hadir: baca" on public.checkins;
create policy "hadir: baca" on public.checkins for select
  using (private.is_owner(invitation_id) or private.is_usher(invitation_id));
drop policy if exists "hadir: catat" on public.checkins;
create policy "hadir: catat" on public.checkins for insert
  with check (by_uid = auth.uid() and (private.is_owner(invitation_id) or private.is_usher(invitation_id))
    and (guest_id is null or exists (select 1 from public.guests g where g.id = guest_id and g.invitation_id = checkins.invitation_id)));
drop policy if exists "hadir: hapus" on public.checkins;
create policy "hadir: hapus" on public.checkins for delete
  using (private.is_owner(invitation_id) or private.is_usher(invitation_id));

alter table public.opens enable row level security;
drop policy if exists "buka: catat" on public.opens;
create policy "buka: catat" on public.opens for insert with check (
  visitor = auth.uid() and exists (select 1 from public.invitations i where i.id = invitation_id and i.status = 'published' and i.owner <> auth.uid()));
drop policy if exists "buka: pemilik baca" on public.opens;
create policy "buka: pemilik baca" on public.opens for select using (private.is_owner(invitation_id));
drop policy if exists "penerima: ganti kunci" on public.ushers;
create policy "penerima: ganti kunci" on public.ushers for update
  using (uid = auth.uid()) with check (uid = auth.uid() and private.key_ok(invitation_id, key));
-- ---------- Tahap 2: kode promo, reseller, komisi ----------
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.admins enable row level security; -- hanya service role

create table if not exists public.resellers (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  name           text not null check (char_length(name) between 2 and 60),
  phone          text check (char_length(phone) <= 20),
  bank           text check (char_length(bank) <= 80),
  code           text not null unique check (code ~ '^[A-Z0-9]{4,16}$'),
  status         text not null default 'pending' check (status in ('pending','active','suspended')),
  commission_pct int  not null default 20 check (commission_pct between 0 and 60),
  created_at     timestamptz not null default now()
);
create or replace function public.guard_reseller() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.role() is distinct from 'service_role' and current_user not in ('postgres','supabase_admin','service_role') then
    if tg_op = 'INSERT' then
      new.status := 'pending'; new.commission_pct := 20; new.user_id := auth.uid();
    else
      new.status := old.status; new.commission_pct := old.commission_pct; new.user_id := old.user_id;
      if old.status <> 'pending' then new.code := old.code; end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists resellers_guard on public.resellers;
create trigger resellers_guard before insert or update on public.resellers
for each row execute function public.guard_reseller();
alter table public.resellers enable row level security;
drop policy if exists "reseller: diri sendiri" on public.resellers;
create policy "reseller: diri sendiri" on public.resellers for select using (user_id = auth.uid());
drop policy if exists "reseller: daftar" on public.resellers;
create policy "reseller: daftar" on public.resellers for insert
  with check (user_id = auth.uid() and coalesce((auth.jwt()->>'is_anonymous')::boolean,false) = false);
drop policy if exists "reseller: ubah" on public.resellers;
create policy "reseller: ubah" on public.resellers for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.promos (
  code        text primary key check (code ~ '^[A-Z0-9]{4,24}$'),
  kind        text not null default 'percent' check (kind in ('percent','amount')),
  value       int  not null check (value > 0),
  plans       text[] not null default '{premium,eksklusif}',
  max_uses    int check (max_uses > 0),
  used        int  not null default 0,
  starts_at   timestamptz,
  ends_at     timestamptz,
  reseller_id uuid references public.resellers(id) on delete cascade,
  active      boolean not null default true,
  note        text,
  created_at  timestamptz not null default now(),
  check (kind <> 'percent' or value <= 100)
);
alter table public.promos enable row level security;
create or replace function private.my_reseller() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.resellers where user_id = auth.uid()
$$;
revoke all on function private.my_reseller() from public;
grant execute on function private.my_reseller() to authenticated;
drop policy if exists "promo: reseller baca miliknya" on public.promos;
create policy "promo: reseller baca miliknya" on public.promos for select using (reseller_id = private.my_reseller());

alter table public.payments add column if not exists list_price int;
alter table public.payments add column if not exists discount int not null default 0;
alter table public.payments add column if not exists promo_code text;

create table if not exists public.commissions (
  order_id    text primary key references public.payments(order_id) on delete cascade,
  reseller_id uuid not null references public.resellers(id) on delete cascade,
  plan        text not null,
  sale        int  not null,
  amount      int  not null,
  status      text not null default 'approved' check (status in ('approved','paid','void')),
  paid_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists commissions_res_idx on public.commissions(reseller_id, created_at desc);
alter table public.commissions enable row level security;
drop policy if exists "komisi: reseller baca" on public.commissions;
create policy "komisi: reseller baca" on public.commissions for select using (reseller_id = private.my_reseller());
-- jadikan akun Anda admin (ganti email):
-- insert into public.admins(user_id) select id from auth.users where email = 'anda@contoh.com';

-- ---------- Tahap 3: layar foto langsung & moderasi ----------
-- perangkat penerima tamu / layar acara juga boleh melihat foto (untuk dinding foto langsung)
create or replace function private.photo_visible(inv_id uuid, guest_id uuid, is_hidden boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.invitations i where i.id = inv_id and (
      i.owner = auth.uid()
      or guest_id = auth.uid()
      or private.is_usher(inv_id)
      or (i.status = 'published' and not is_hidden and (i.reveal_at is null or i.reveal_at <= now()))
    ))
$$;
-- foto hanya boleh diubah kolom hidden-nya (mencegah path diarahkan ke file lain)
revoke update on public.photos from anon, authenticated;
grant update (hidden) on public.photos to authenticated;
drop policy if exists "foto: penerima moderasi" on public.photos;
create policy "foto: penerima moderasi" on public.photos for update using (private.is_usher(invitation_id));
