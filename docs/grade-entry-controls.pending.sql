-- Independent server-only override; official academic dates are untouched.
create table if not exists public.grade_entry_controls (
  period_id uuid primary key references public.grade_periods(id) on delete cascade,
  state text not null default 'auto' check (state in ('auto','open','closed')),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
alter table public.grade_entry_controls enable row level security;
revoke all on public.grade_entry_controls from public, anon, authenticated;
grant select, insert, update, delete on public.grade_entry_controls to service_role;
