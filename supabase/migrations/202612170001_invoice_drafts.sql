create table if not exists public.invoice_drafts (
 id uuid primary key default gen_random_uuid(),
 payload jsonb not null check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=20000),
 created_at timestamptz not null default now(),
 issued_at timestamptz
);
alter table public.invoice_drafts enable row level security;
alter table public.invoice_drafts force row level security;
revoke all on public.invoice_drafts from public, anon, authenticated;
grant select, insert, update on public.invoice_drafts to authenticated;
create policy "Green Top draft admin guard" on public.invoice_drafts as restrictive for all to authenticated using (public.is_green_top_admin()) with check (public.is_green_top_admin());
create policy "Green Top draft admin access" on public.invoice_drafts for all to authenticated using (public.is_green_top_admin()) with check (public.is_green_top_admin());
