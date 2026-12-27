-- EMİ İSG DENETİM - başlangıç şeması
-- Üretime almadan önce RLS politikalarını ve kullanıcı rollerini kurum ihtiyaçlarına göre gözden geçirin.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null default 'inspector' check (role in ('admin','inspector','site_chief','viewer')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  region text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.contractors (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  active boolean not null default true
);

create table if not exists public.inspection_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,
  version integer not null default 1,
  active boolean not null default true
);

create table if not exists public.inspections (
  id uuid primary key default gen_random_uuid(),
  inspection_no text not null unique,
  project_id uuid references public.projects(id),
  contractor_id uuid references public.contractors(id),
  inspector_id uuid references public.profiles(id),
  region text not null,
  inspection_date date not null,
  crew text,
  status text not null default 'draft' check (status in ('draft','submitted','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.inspection_items (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.inspections(id) on delete cascade,
  category text not null,
  item_text text not null,
  result text not null check (result in ('compliant','non_compliant','not_applicable','pending')),
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.findings (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.inspections(id) on delete cascade,
  inspection_item_id uuid references public.inspection_items(id) on delete set null,
  description text not null,
  suggested_action text,
  risk_level text check (risk_level in ('low','medium','high','critical')),
  responsible text,
  due_date date,
  status text not null default 'open' check (status in ('open','in_progress','pending_verification','closed')),
  created_at timestamptz not null default now()
);

create table if not exists public.inspection_photos (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid not null references public.inspections(id) on delete cascade,
  finding_id uuid references public.findings(id) on delete cascade,
  storage_path text not null,
  uploaded_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.email_logs (
  id uuid primary key default gen_random_uuid(),
  inspection_id uuid references public.inspections(id) on delete set null,
  recipient text not null,
  subject text not null,
  status text not null default 'queued',
  provider_message_id text,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id),
  entity_type text not null,
  entity_id text not null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.contractors enable row level security;
alter table public.inspection_templates enable row level security;
alter table public.inspections enable row level security;
alter table public.inspection_items enable row level security;
alter table public.findings enable row level security;
alter table public.inspection_photos enable row level security;
alter table public.email_logs enable row level security;
alter table public.audit_logs enable row level security;

-- Güvenli varsayılan: RLS etkin, erişim politikaları henüz tanımlı değil.
-- Admin/inspector/viewer rolleri ve firma/proje kapsamı netleştirildikten sonra
-- SELECT/INSERT/UPDATE politikaları eklenmelidir. Service role anahtarını istemciye koymayın.
