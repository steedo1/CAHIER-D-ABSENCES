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


-- Pending migration; validate in an isolated instance before applying.
create table public.professional_card_settings (
 institution_id uuid primary key references public.institutions(id) on delete cascade,
 signature_slot text not null check(signature_slot in ('general','french','arabic')),
 visual_revision integer not null check(visual_revision >= 0),
 approved_by uuid not null,
 approved_at timestamptz not null default now()
);
create table public.nexa_professional_archives (
 id uuid primary key,
 institution_id uuid not null references public.institutions(id),
 academic_year text not null check(academic_year ~ '^[0-9]{4}-[0-9]{4}$'),
 actor_id uuid not null,
 previous_id uuid references public.nexa_professional_archives(id),
 version integer not null default 1 check(version>0),
 request_digest text not null check(length(request_digest)=64),
 format text not null check(format in ('pvc','a4')),
 object_path text not null unique,
 size_bytes integer not null check(size_bytes between 1 and 12582912),
 cards jsonb not null check(jsonb_typeof(cards)='array' and jsonb_array_length(cards) between 1 and 10),
 created_at timestamptz not null default now(),
 revoked_at timestamptz,
 unique(institution_id,academic_year,request_digest,version)
);
create index nexa_professional_archive_school on public.nexa_professional_archives(institution_id,academic_year,created_at desc);
alter table public.professional_card_settings enable row level security;
alter table public.nexa_professional_archives enable row level security;
revoke all on public.professional_card_settings,public.nexa_professional_archives from public,anon,authenticated;
grant select,insert,update,delete on public.professional_card_settings,public.nexa_professional_archives to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('nexa-professional-cards','nexa-professional-cards',false,12582912,array['application/pdf'])
on conflict(id) do update set public=false,file_size_limit=12582912,allowed_mime_types=array['application/pdf'];
create policy nexa_professional_server_only on storage.objects as restrictive for all to anon,authenticated
using(bucket_id <> 'nexa-professional-cards') with check(bucket_id <> 'nexa-professional-cards');

create table public.nexa_professional_downloads (
 id bigint generated always as identity primary key,
 archive_id uuid not null references public.nexa_professional_archives(id),
 institution_id uuid not null references public.institutions(id),
 actor_id uuid not null,
 created_at timestamptz not null default now()
);
alter table public.nexa_professional_downloads enable row level security;
revoke all on public.nexa_professional_downloads from public,anon,authenticated;
grant select,insert on public.nexa_professional_downloads to service_role;
grant usage,select on sequence public.nexa_professional_downloads_id_seq to service_role;

create table public.nexa_professional_orders (
 id uuid primary key default gen_random_uuid(),
 institution_id uuid not null references public.institutions(id),
 academic_year text not null check(academic_year ~ '^[0-9]{4}-[0-9]{4}$'),
 submitted_by uuid not null,
 profile_ids uuid[] not null check(cardinality(profile_ids) between 1 and 10),
 selection_digest text not null check(length(selection_digest)=64),
 status text not null default 'pending' check(status in ('pending','completed','cancelled')),
 archive_id uuid references public.nexa_professional_archives(id),
 completed_by uuid,
 completed_at timestamptz,
 created_at timestamptz not null default now(),
 check ((status='completed')=(archive_id is not null and completed_at is not null and completed_by is not null))
);
create unique index nexa_professional_order_open on public.nexa_professional_orders(institution_id,academic_year,selection_digest) where status='pending';
create index nexa_professional_order_school on public.nexa_professional_orders(institution_id,academic_year,created_at desc);
alter table public.nexa_professional_orders enable row level security;
revoke all on public.nexa_professional_orders from public,anon,authenticated;
grant select,insert,update on public.nexa_professional_orders to service_role;
