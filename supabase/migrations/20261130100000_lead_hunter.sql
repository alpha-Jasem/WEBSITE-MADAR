-- Lead Hunter (استقطاب العملاء): companies in our two sectors (real estate, health/beauty) in Jeddah and Riyadh,
-- plus businesses showing interest in AI agents through their public ads. Each lead keeps the best contact found:
-- a decision maker (CEO / owner / GM / medical director) is high priority, a reception or general line is low.

create table if not exists public.lead_hunter_runs (
  id uuid primary key default gen_random_uuid(),
  segment text not null check (segment in ('sector', 'ai_interest')),
  sector text,
  city text not null default '',
  status text not null default 'running' check (status in ('running', 'done', 'failed')),
  found int not null default 0,
  added int not null default 0,
  high int not null default 0,
  -- AI-interest runs: advertisers that sell AI agents themselves (competitors) are counted, not saved as leads.
  competitors int not null default 0,
  keywords text[] not null default '{}',
  apify_run_id text,
  dataset_id text,
  processed int not null default 0,
  total int not null default 0,
  error text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.lead_hunter_leads (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.lead_hunter_runs(id) on delete set null,
  segment text not null check (segment in ('sector', 'ai_interest')),
  sector text not null check (sector in ('real_estate', 'health', 'other')),
  city text not null default '',
  company_name text not null,
  company_key text generated always as (lower(btrim(company_name))) stored,
  domain text,
  website text not null default '',
  company_phone text,
  category text not null default '',
  address text not null default '',
  -- Best contact found for the company.
  contact_name text,
  contact_title text,
  contact_email text,
  contact_phone text,
  contact_linkedin text,
  is_decision_maker boolean not null default false,
  -- 'management' = a decision maker's own line, 'reception' = the public / front-desk number.
  phone_type text not null default 'unknown' check (phone_type in ('management', 'reception', 'unknown')),
  priority text not null default 'low' check (priority in ('high', 'low')),
  enrichment_source text,
  -- AI-interest segment: the public ad that showed the interest.
  ad_text text,
  ad_url text,
  ai_signal text,
  status text not null default 'new' check (status in ('new', 'emailed', 'replied', 'meeting', 'won', 'lost')),
  unsubscribed boolean not null default false,
  unsubscribe_token uuid not null default gen_random_uuid(),
  last_emailed_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.lead_hunter_leads
  add constraint lead_hunter_leads_company_uniq unique (segment, company_key, city);
create index if not exists lead_hunter_leads_priority_idx on public.lead_hunter_leads (priority, created_at desc);
create unique index if not exists lead_hunter_leads_unsub_key on public.lead_hunter_leads (unsubscribe_token);

create table if not exists public.lead_hunter_emails (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.lead_hunter_leads(id) on delete cascade,
  to_email text not null,
  subject text not null,
  status text not null check (status in ('sent', 'failed', 'skipped')),
  provider_id text,
  error text,
  sent_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

alter table public.lead_hunter_runs enable row level security;
alter table public.lead_hunter_leads enable row level security;
alter table public.lead_hunter_emails enable row level security;

create policy lead_hunter_runs_admin on public.lead_hunter_runs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy lead_hunter_leads_admin on public.lead_hunter_leads for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy lead_hunter_emails_admin on public.lead_hunter_emails for select to authenticated
  using (public.is_admin());
