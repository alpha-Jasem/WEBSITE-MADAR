-- LinkedIn decision-makers (owners / managers) with email and phone, fetched through Apify for the admin Outreach section.
create table if not exists public.linkedin_contacts (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.outreach_runs(id) on delete set null,
  full_name text not null,
  job_title text not null default '',
  company text not null default '',
  industry text not null default '',
  city text not null default '',
  email text not null default '',
  phone text not null default '',
  is_mobile boolean not null default false,
  linkedin_url text not null default '',
  company_website text not null default '',
  company_linkedin text not null default '',
  dedupe_key text not null,
  status text not null default 'new' check (status in ('new','contacted','replied','meeting','won','lost','no_answer')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists linkedin_contacts_dedupe_key on public.linkedin_contacts(dedupe_key);
create index if not exists linkedin_contacts_created_idx on public.linkedin_contacts(created_at desc);

alter table public.linkedin_contacts enable row level security;

create policy linkedin_contacts_admin on public.linkedin_contacts for all
  using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'))
  with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'));
