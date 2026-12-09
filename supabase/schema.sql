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
  select s = any (array['login','logout','dashboard','buat','auth','api','tema','harga','admin','kamera','_next','favicon.ico','rangkai'])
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
