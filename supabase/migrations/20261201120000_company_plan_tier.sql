-- The plan a company is on: free (nothing included), starter, pro, scale or enterprise.
-- Only an admin may change it: the sensitive-column guard below rejects a tenant's own attempt.

alter table public.companies add column if not exists plan_tier text not null default 'free';
alter table public.companies drop constraint if exists companies_plan_tier_check;
alter table public.companies add constraint companies_plan_tier_check check (plan_tier in ('free', 'starter', 'pro', 'scale', 'enterprise'));

-- Companies that already count as subscribed (not a trial, active, with start and end dates) are Starter until an admin sets their real plan.
update public.companies
   set plan_tier = 'starter'
 where plan_tier = 'free'
   and status <> 'trial'
   and subscription_status = 'active'
   and subscription_start_date is not null
   and subscription_end_date is not null;

create or replace function public.guard_company_sensitive_columns()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if (new.plan, new.status, new.message_limit, new.messages_used, new.plan_reset_at, new.trial_ends_at,
        new.clinic_plan_code, new.subscription_status, new.subscription_start_date, new.subscription_end_date,
        new.monthly_usage_cycle_start, new.monthly_usage_cycle_end, new.manual_override_status,
        new.payment_provider, new.external_subscription_id, new.last_payment_status, new.last_payment_at,
        new.auth_user_id, new.dashboard_modules, new.package_type, new.webhook_token, new.public_checkin_token, new.is_demo,
        new.plan_tier)
       is distinct from
       (old.plan, old.status, old.message_limit, old.messages_used, old.plan_reset_at, old.trial_ends_at,
        old.clinic_plan_code, old.subscription_status, old.subscription_start_date, old.subscription_end_date,
        old.monthly_usage_cycle_start, old.monthly_usage_cycle_end, old.manual_override_status,
        old.payment_provider, old.external_subscription_id, old.last_payment_status, old.last_payment_at,
        old.auth_user_id, old.dashboard_modules, old.package_type, old.webhook_token, old.public_checkin_token, old.is_demo,
        old.plan_tier)
    then
      raise exception 'forbidden_company_field_change' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- A plan runs from its start date to its end date. If the end date passes without a renewal, the company goes back to the Free plan.
create or replace function public.expire_company_plans()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  update public.companies
     set plan_tier = 'free', status = 'trial', subscription_status = 'expired', updated_at = now()
   where plan_tier <> 'free'
     and subscription_end_date is not null
     and subscription_end_date < current_date;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.expire_company_plans() from public, anon, authenticated;

-- Every night, a little after midnight Saudi time, when pg_cron is available.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('expire-company-plans', '10 21 * * *', 'select public.expire_company_plans()');
  end if;
end $$;
