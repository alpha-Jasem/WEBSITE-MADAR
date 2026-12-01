-- Auto-renew switch per company. It is only a switch for now: no payment method is connected, so nothing is charged.
-- Only an admin changes it (the guard below rejects a tenant's own attempt).

alter table public.companies add column if not exists auto_renew boolean not null default false;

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
        new.plan_tier, new.auto_renew)
       is distinct from
       (old.plan, old.status, old.message_limit, old.messages_used, old.plan_reset_at, old.trial_ends_at,
        old.clinic_plan_code, old.subscription_status, old.subscription_start_date, old.subscription_end_date,
        old.monthly_usage_cycle_start, old.monthly_usage_cycle_end, old.manual_override_status,
        old.payment_provider, old.external_subscription_id, old.last_payment_status, old.last_payment_at,
        old.auth_user_id, old.dashboard_modules, old.package_type, old.webhook_token, old.public_checkin_token, old.is_demo,
        old.plan_tier, old.auto_renew)
    then
      raise exception 'forbidden_company_field_change' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
