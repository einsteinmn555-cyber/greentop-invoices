-- Configurable retention for security audit data, with a guarded daily cleanup.
create table if not exists public.invoice_security_settings (
  id smallint primary key default 1 check (id = 1),
  event_retention_days smallint not null default 180 check (event_retention_days between 30 and 365),
  last_cleanup_at timestamptz,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.invoice_security_settings (id, event_retention_days)
values (1, 180)
on conflict (id) do nothing;

alter table public.invoice_security_settings enable row level security;
alter table public.invoice_security_settings force row level security;
revoke all on public.invoice_security_settings from public, anon, authenticated;
grant all on public.invoice_security_settings to service_role;

create or replace function public.cleanup_expired_invoice_security()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_days smallint;
  v_last timestamptz;
  v_events integer := 0;
  v_codes integer := 0;
  v_sessions integer := 0;
begin
  select event_retention_days, last_cleanup_at
    into v_days, v_last
  from public.invoice_security_settings
  where id = 1
  for update;

  if not found then
    insert into public.invoice_security_settings (id, event_retention_days)
    values (1, 180)
    on conflict (id) do nothing;
    select event_retention_days, last_cleanup_at
      into v_days, v_last
    from public.invoice_security_settings
    where id = 1
    for update;
  end if;

  if v_last is not null and v_last > now() - interval '24 hours' then
    return jsonb_build_object('skipped', true, 'deleted_events', 0, 'deleted_codes', 0, 'deleted_sessions', 0);
  end if;

  delete from public.invoice_security_access_events
  where created_at < now() - make_interval(days => v_days);
  get diagnostics v_events = row_count;

  delete from public.invoice_security_access_codes
  where created_at < now() - interval '7 days'
    and (consumed_at is not null or expires_at < now());
  get diagnostics v_codes = row_count;

  delete from public.invoice_security_access_sessions
  where expires_at < now() - interval '7 days';
  get diagnostics v_sessions = row_count;

  update public.invoice_security_settings
  set last_cleanup_at = now(), updated_at = now()
  where id = 1;

  return jsonb_build_object(
    'skipped', false,
    'retention_days', v_days,
    'deleted_events', v_events,
    'deleted_codes', v_codes,
    'deleted_sessions', v_sessions
  );
end;
$function$;

revoke all on function public.cleanup_expired_invoice_security() from public, anon, authenticated;
grant execute on function public.cleanup_expired_invoice_security() to service_role;
