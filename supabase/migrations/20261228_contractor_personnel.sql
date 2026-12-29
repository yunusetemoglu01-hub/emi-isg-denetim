-- EMİ İSG DENETİM v0.6.10: alt yüklenici personel havuzu
create table if not exists public.contractor_personnel (
  id uuid primary key default gen_random_uuid(),
  contractor_name text not null,
  full_name text not null,
  job_title text not null default '',
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists contractor_personnel_contractor_name_idx
  on public.contractor_personnel (lower(contractor_name));
create index if not exists contractor_personnel_active_idx
  on public.contractor_personnel (active);

alter table public.contractor_personnel enable row level security;

grant select, insert, update, delete on public.contractor_personnel to authenticated;

-- Aktif saha rolleri kayıtlı personeli okuyabilir.
drop policy if exists "contractor_personnel_select_active_users" on public.contractor_personnel;
create policy "contractor_personnel_select_active_users"
on public.contractor_personnel for select to authenticated
using (exists (
  select 1 from public.profiles p
  where p.id = auth.uid() and p.active = true
    and p.role in ('admin','inspector','site_chief')
));

-- Ekleme, düzenleme ve pasife alma yalnızca Admin ve İSG Uzmanı.
drop policy if exists "contractor_personnel_insert_managers" on public.contractor_personnel;
create policy "contractor_personnel_insert_managers"
on public.contractor_personnel for insert to authenticated
with check (exists (
  select 1 from public.profiles p
  where p.id = auth.uid() and p.active = true
    and p.role in ('admin','inspector')
));

drop policy if exists "contractor_personnel_update_managers" on public.contractor_personnel;
create policy "contractor_personnel_update_managers"
on public.contractor_personnel for update to authenticated
using (exists (
  select 1 from public.profiles p
  where p.id = auth.uid() and p.active = true
    and p.role in ('admin','inspector')
))
with check (exists (
  select 1 from public.profiles p
  where p.id = auth.uid() and p.active = true
    and p.role in ('admin','inspector')
));

drop policy if exists "contractor_personnel_delete_managers" on public.contractor_personnel;
create policy "contractor_personnel_delete_managers"
on public.contractor_personnel for delete to authenticated
using (exists (
  select 1 from public.profiles p
  where p.id = auth.uid() and p.active = true
    and p.role in ('admin','inspector')
));
