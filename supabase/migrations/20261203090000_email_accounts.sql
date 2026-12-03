-- Gmail linked to a company through Google's OAuth, for the dashboard's email inbox.
-- The visible part (which address is linked) is readable by the company's own users.
-- The tokens live in their own table that only the service role can touch.

create table if not exists public.email_accounts (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id) on delete cascade,
  provider     text not null default 'google' check (provider in ('google')),
  email        text not null,
  status       text not null default 'connected' check (status in ('connected', 'needs_reconnect')),
  connected_by uuid,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (company_id, provider, email)
);

create table if not exists public.email_account_tokens (
  account_id    uuid primary key references public.email_accounts(id) on delete cascade,
  access_token  text,
  refresh_token text not null,
  expires_at    timestamptz,
  scope         text,
  updated_at    timestamptz not null default now()
);

comment on table public.email_account_tokens is 'Google OAuth tokens for a linked mailbox. Service role only.';

alter table public.email_account_tokens enable row level security;
revoke all on public.email_account_tokens from anon, authenticated;

alter table public.email_accounts enable row level security;
revoke all on public.email_accounts from anon;
grant select on public.email_accounts to authenticated;

drop policy if exists email_accounts_read on public.email_accounts;
create policy email_accounts_read on public.email_accounts
  for select to authenticated
  using (company_id = public.get_my_clinic_company_id() or public.is_admin());
