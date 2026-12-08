-- Pending migration: generate a versioned migration in an isolated Supabase instance before release.
-- No changes to authentication, role assignments or student photos.
create table public.staff_professional_profiles (
  institution_id uuid not null references public.institutions(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  function_label text not null default '' check (char_length(function_label) <= 160),
  matricule text not null default '' check (char_length(matricule) <= 80),
  updated_at timestamptz not null default now(),
  primary key (institution_id, profile_id)
);
alter table public.staff_professional_profiles enable row level security;
revoke all on public.staff_professional_profiles from public, anon, authenticated;
grant select, insert, update, delete on public.staff_professional_profiles to service_role;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('staff-photos','staff-photos',false,5242880,array['image/jpeg'])
on conflict (id) do update set public=false, file_size_limit=5242880, allowed_mime_types=array['image/jpeg'];
-- Deny browser access even if an unrelated permissive Storage policy exists.
create policy staff_photos_server_only on storage.objects as restrictive
for all to anon, authenticated
using (bucket_id <> 'staff-photos') with check (bucket_id <> 'staff-photos');
