-- Additive role-based invoice security foundation.
-- Existing invoices remain in legacy mode; only invoices inserted after this migration
-- are marked role_v1. Do not alter existing tokens, short codes, file paths, or PDFs.

alter table public.invoices
  add column if not exists security_mode text not null default 'legacy';

alter table public.invoices
  drop constraint if exists invoices_security_mode_check;

alter table public.invoices
  add constraint invoices_security_mode_check
  check (security_mode in ('legacy', 'role_v1'));

create or replace function public.mark_new_invoice_role_security()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.security_mode := 'role_v1';
  end if;
  return new;
end;
$$;

drop trigger if exists mark_new_invoice_role_security on public.invoices;
create trigger mark_new_invoice_role_security
before insert on public.invoices
for each row execute function public.mark_new_invoice_role_security();

create table if not exists public.invoice_security_role_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  role text not null check (role in ('captain', 'employee')),
  display_name text not null check (char_length(trim(display_name)) between 1 and 120),
  phone text not null check (phone ~ '^965[0-9]{8}$'),
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint role_assignments_role_phone_unique unique (role, phone)
);
create unique index if not exists role_assignments_user_role_unique
  on public.invoice_security_role_assignments (user_id, role)
  where user_id is not null;

create table if not exists public.invoice_security_access_codes (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  recipient_phone text not null check (recipient_phone ~ '^965[0-9]{8}$'),
  recipient_role text not null check (recipient_role in ('customer', 'captain', 'employee')),
  code_hash text not null check (code_hash ~ '^[a-f0-9]{64}$'),
  reason text not null check (char_length(trim(reason)) between 2 and 300),
  session_minutes smallint not null check (session_minutes between 1 and 1440),
  expires_at timestamptz not null,
  attempts smallint not null default 0 check (attempts between 0 and 10),
  max_attempts smallint not null default 5 check (max_attempts between 1 and 10),
  consumed_at timestamptz,
  revoked_at timestamptz,
  issued_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists access_codes_invoice_created_idx
  on public.invoice_security_access_codes (invoice_id, created_at desc);
create index if not exists access_codes_phone_created_idx
  on public.invoice_security_access_codes (recipient_phone, created_at desc);

create table if not exists public.invoice_security_access_sessions (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  role text not null check (role in ('customer', 'captain', 'employee', 'owner')),
  preview_role text check (preview_role in ('customer', 'captain', 'employee')),
  recipient_user_id uuid references auth.users(id) on delete set null,
  recipient_phone text,
  session_token_hash text not null unique check (session_token_hash ~ '^[a-f0-9]{64}$'),
  session_reference text not null unique,
  is_owner_preview boolean not null default false,
  device_id_hash text,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check ((role = 'owner') = is_owner_preview),
  check ((is_owner_preview and preview_role is not null) or (not is_owner_preview and preview_role is null))
);

create index if not exists access_sessions_invoice_created_idx
  on public.invoice_security_access_sessions (invoice_id, created_at desc);
create index if not exists access_sessions_expiry_idx
  on public.invoice_security_access_sessions (expires_at)
  where revoked_at is null;

create table if not exists public.invoice_security_access_events (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid references public.invoices(id) on delete set null,
  session_id uuid references public.invoice_security_access_sessions(id) on delete set null,
  role text check (role in ('customer', 'captain', 'employee', 'owner', 'unknown')),
  actor_user_id uuid references auth.users(id) on delete set null,
  recipient_phone text check (recipient_phone is null or recipient_phone ~ '^965[0-9]{8} text not null check (event_type in (
    'code_issued', 'code_rejected', 'code_redeemed', 'session_created',
    'invoice_viewed', 'session_expired', 'session_revoked', 'owner_preview'
  )),
  session_reference text,
  device_id_hash text,
  user_agent text,
  detail jsonb not null default '{}'::jsonb
    check (octet_length(detail::text) <= 2000),
  created_at timestamptz not null default now()
);

create index if not exists access_events_invoice_created_idx
  on public.invoice_security_access_events (invoice_id, created_at desc);
create index if not exists access_events_reference_idx
  on public.invoice_security_access_events (session_reference)
  where session_reference is not null;
create index if not exists access_events_created_idx
  on public.invoice_security_access_events (created_at desc);

alter table public.invoice_security_role_assignments enable row level security;
alter table public.invoice_security_role_assignments force row level security;
alter table public.invoice_security_access_codes enable row level security;
alter table public.invoice_security_access_codes force row level security;
alter table public.invoice_security_access_sessions enable row level security;
alter table public.invoice_security_access_sessions force row level security;
alter table public.invoice_security_access_events enable row level security;
alter table public.invoice_security_access_events force row level security;

revoke all on public.invoice_security_role_assignments, public.invoice_security_access_codes,
  public.invoice_security_access_sessions, public.invoice_security_access_events
  from public, anon, authenticated;
grant all on public.invoice_security_role_assignments, public.invoice_security_access_codes,
  public.invoice_security_access_sessions, public.invoice_security_access_events
  to service_role;

comment on column public.invoices.security_mode is
  'legacy preserves existing customer links; role_v1 is reserved for the new role-based access flow.';
comment on table public.invoice_security_role_assignments is 'Server-only staff role assignments. No direct client grants.';
comment on table public.invoice_security_access_codes is 'Server-only one-time code hashes. Plaintext codes are never stored.';
comment on table public.invoice_security_access_sessions is 'Server-only hashed access sessions and references.';
comment on table public.invoice_security_access_events is 'Server-only audit events for invoice access.';


-- Atomic, row-locked code redemption prevents two devices consuming one code.
create or replace function public.consume_invoice_access_code(
  p_invoice_id uuid,
  p_phone text,
  p_role text,
  p_code_hash text
)
returns table(status text, session_minutes smallint, code_id uuid, issued_by uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code public.invoice_security_access_codes%rowtype;
begin
  select * into v_code
  from public.invoice_security_access_codes
  where invoice_id = p_invoice_id
    and recipient_phone = p_phone
    and recipient_role = p_role
    and revoked_at is null
    and consumed_at is null
  order by created_at desc
  limit 1
  for update;

  if not found then
    return query select 'not_found'::text, null::smallint, null::uuid, null::uuid;
    return;
  end if;

  if v_code.expires_at <= now() then
    return query select 'expired'::text, null::smallint, v_code.id, v_code.issued_by;
    return;
  end if;

  if v_code.attempts >= v_code.max_attempts then
    return query select 'locked'::text, null::smallint, v_code.id, v_code.issued_by;
    return;
  end if;

  if v_code.code_hash <> p_code_hash then
    update public.invoice_security_access_codes
    set attempts = attempts + 1
    where id = v_code.id;
    return query select 'invalid'::text, null::smallint, v_code.id, v_code.issued_by;
    return;
  end if;

  update public.invoice_security_access_codes
  set consumed_at = now()
  where id = v_code.id;

  return query select 'success'::text, v_code.session_minutes, v_code.id, v_code.issued_by;
end;
$$;

revoke all on function public.consume_invoice_access_code(uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.consume_invoice_access_code(uuid, text, text, text)
  to service_role;
),
  event_type text not null check (event_type in (
    'code_issued', 'code_rejected', 'code_redeemed', 'session_created',
    'invoice_viewed', 'session_expired', 'session_revoked', 'owner_preview'
  )),
  session_reference text,
  device_id_hash text,
  user_agent text,
  detail jsonb not null default '{}'::jsonb
    check (octet_length(detail::text) <= 2000),
  created_at timestamptz not null default now()
);

create index if not exists access_events_invoice_created_idx
  on public.invoice_security_access_events (invoice_id, created_at desc);
create index if not exists access_events_reference_idx
  on public.invoice_security_access_events (session_reference)
  where session_reference is not null;
create index if not exists access_events_created_idx
  on public.invoice_security_access_events (created_at desc);

alter table public.invoice_security_role_assignments enable row level security;
alter table public.invoice_security_role_assignments force row level security;
alter table public.invoice_security_access_codes enable row level security;
alter table public.invoice_security_access_codes force row level security;
alter table public.invoice_security_access_sessions enable row level security;
alter table public.invoice_security_access_sessions force row level security;
alter table public.invoice_security_access_events enable row level security;
alter table public.invoice_security_access_events force row level security;

revoke all on public.invoice_security_role_assignments, public.invoice_security_access_codes,
  public.invoice_security_access_sessions, public.invoice_security_access_events
  from public, anon, authenticated;
grant all on public.invoice_security_role_assignments, public.invoice_security_access_codes,
  public.invoice_security_access_sessions, public.invoice_security_access_events
  to service_role;

comment on column public.invoices.security_mode is
  'legacy preserves existing customer links; role_v1 is reserved for the new role-based access flow.';
comment on table public.invoice_security_role_assignments is 'Server-only staff role assignments. No direct client grants.';
comment on table public.invoice_security_access_codes is 'Server-only one-time code hashes. Plaintext codes are never stored.';
comment on table public.invoice_security_access_sessions is 'Server-only hashed access sessions and references.';
comment on table public.invoice_security_access_events is 'Server-only audit events for invoice access.';


-- Atomic, row-locked code redemption prevents two devices consuming one code.
create or replace function public.consume_invoice_access_code(
  p_invoice_id uuid,
  p_phone text,
  p_role text,
  p_code_hash text
)
returns table(status text, session_minutes smallint, code_id uuid, issued_by uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code public.invoice_security_access_codes%rowtype;
begin
  select * into v_code
  from public.invoice_security_access_codes
  where invoice_id = p_invoice_id
    and recipient_phone = p_phone
    and recipient_role = p_role
    and revoked_at is null
    and consumed_at is null
  order by created_at desc
  limit 1
  for update;

  if not found then
    return query select 'not_found'::text, null::smallint, null::uuid, null::uuid;
    return;
  end if;

  if v_code.expires_at <= now() then
    return query select 'expired'::text, null::smallint, v_code.id, v_code.issued_by;
    return;
  end if;

  if v_code.attempts >= v_code.max_attempts then
    return query select 'locked'::text, null::smallint, v_code.id, v_code.issued_by;
    return;
  end if;

  if v_code.code_hash <> p_code_hash then
    update public.invoice_security_access_codes
    set attempts = attempts + 1
    where id = v_code.id;
    return query select 'invalid'::text, null::smallint, v_code.id, v_code.issued_by;
    return;
  end if;

  update public.invoice_security_access_codes
  set consumed_at = now()
  where id = v_code.id;

  return query select 'success'::text, v_code.session_minutes, v_code.id, v_code.issued_by;
end;
$$;

revoke all on function public.consume_invoice_access_code(uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.consume_invoice_access_code(uuid, text, text, text)
  to service_role;
