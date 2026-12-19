-- Permanent, globally increasing invoice numbering and exact admin lookup.
-- Old invoices retain their original printed number, file and customer link.
create schema if not exists greentop_private;
revoke all on schema greentop_private from public, anon, authenticated;
grant usage on schema greentop_private to authenticated;

create or replace function public.normalized_invoice_number(value text)
returns text language sql immutable strict security invoker set search_path = ''
as $$
 select lower(regexp_replace(regexp_replace(translate(value,'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789'),'[[:space:]]','','g'),'^#+','','g'));
$$;

create unique index if not exists invoices_normalized_number_unique
 on public.invoices(public.normalized_invoice_number(invoice_number));

create table greentop_private.number_state (
 singleton boolean primary key default true check (singleton),
 last_reserved bigint not null,
 last_issued bigint not null
);
create table greentop_private.number_registry (
 number_key text primary key,
 serial bigint unique,
 issued boolean not null default false
);
alter table greentop_private.number_state enable row level security;
alter table greentop_private.number_registry enable row level security;
revoke all on all tables in schema greentop_private from public, anon, authenticated;

-- Serial only concerns this portal's GT-generated numbers, not imported legacy PDFs.
insert into greentop_private.number_state(singleton,last_reserved,last_issued)
select true, greatest(100000,coalesce(max(substring(invoice_number from '^GT-[0-9]{8}-([0-9]+)$')::bigint),0)),
 greatest(100000,coalesce(max(substring(invoice_number from '^GT-[0-9]{8}-([0-9]+)$')::bigint),0))
from public.invoices;
insert into greentop_private.number_registry(number_key,issued)
select public.normalized_invoice_number(invoice_number),true from public.invoices;

create function greentop_private.reserve_number()
returns text language plpgsql security definer set search_path = ''
as $$
declare n bigint; result text;
begin
 if auth.uid() is null or not public.is_green_top_admin() then raise exception 'not authorized' using errcode='42501'; end if;
 -- Row update serializes concurrent sessions. Steps 7–83, no restart at midnight.
 update greentop_private.number_state set last_reserved=last_reserved+7+floor(random()*77)::bigint
 where singleton returning last_reserved into n;
 result := 'GT-'||to_char(now() at time zone 'Asia/Kuwait','YYYYMMDD')||'-'||n::text;
 insert into greentop_private.number_registry(number_key,serial) values(public.normalized_invoice_number(result),n);
 return result;
end;
$$;
revoke all on function greentop_private.reserve_number() from public, anon, authenticated;
grant execute on function greentop_private.reserve_number() to authenticated;

create function public.reserve_invoice_number()
returns text language sql security invoker set search_path = ''
as $$ select greentop_private.reserve_number(); $$;
revoke all on function public.reserve_invoice_number() from public, anon, authenticated;
grant execute on function public.reserve_invoice_number() to authenticated;

create function greentop_private.guard_invoice_number()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare k text; n bigint; used boolean; floor_number bigint;
begin
 if TG_OP='UPDATE' then
  if new.invoice_number is distinct from old.invoice_number then
    raise exception 'GT_NUMBER_IMMUTABLE' using errcode='23514';
  end if;
  return new;
 end if;
 k := public.normalized_invoice_number(new.invoice_number);
 if k ~ '^gt-[0-9]{8}-[0-9]+$' then
  -- Only a server-reserved serial may be issued. Lock state first in all paths.
  select last_issued into floor_number from greentop_private.number_state where singleton for update;
  select serial,issued into n,used from greentop_private.number_registry where number_key=k;
  if n is null or used or n<=floor_number or new.invoice_number <> 'GT-'||substring(k from 4 for 8)||'-'||n::text
  then raise exception 'GT_NUMBER_STALE' using errcode='23514'; end if;
  update greentop_private.number_registry set issued=true where number_key=k;
  update greentop_private.number_state set last_issued=n where singleton;
 else
  -- An existing PDF keeps its already-printed reference; deleted numbers are never reused.
  insert into greentop_private.number_registry(number_key,issued) values(k,true);
 end if;
 return new;
end;
$$;
revoke all on function greentop_private.guard_invoice_number() from public, anon, authenticated;
create trigger guard_invoice_number
 before insert or update of invoice_number on public.invoices
 for each row execute function greentop_private.guard_invoice_number();

create function public.find_invoice_by_number(lookup_number text)
returns setof public.invoices language sql stable security invoker set search_path = ''
as $$
 select i.* from public.invoices i where public.is_green_top_admin()
 and public.normalized_invoice_number(i.invoice_number)=public.normalized_invoice_number(lookup_number);
$$;
revoke all on function public.find_invoice_by_number(text) from public, anon, authenticated;
grant execute on function public.find_invoice_by_number(text) to authenticated;
