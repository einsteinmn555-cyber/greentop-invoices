-- One public-facing configuration row; no customer or private invoice data.
create table public.portal_announcements (
  id smallint primary key check (id = 1),
  enabled boolean not null default true,
  message_text text not null check (
    char_length(message_text) <= 2000
    and cardinality(string_to_array(message_text, chr(10))) <= 12
    and message_text !~ ('[^' || chr(10) || ']{161}')
    and position(chr(13) in message_text) = 0
  ),
  constraint announcements_enabled_nonempty check (not enabled or btrim(message_text, E' \n\t') <> '')
);
alter table public.portal_announcements enable row level security;
alter table public.portal_announcements force row level security;
revoke all on public.portal_announcements from public, anon, authenticated;
grant select on public.portal_announcements to anon, authenticated;
grant update (enabled, message_text) on public.portal_announcements to authenticated;
-- Published messages are readable by any customer, but disabled messages are not public.
create policy "Published announcements read" on public.portal_announcements
  for select to anon, authenticated using (enabled);
create policy "Green Top admin announcement read" on public.portal_announcements
  for select to authenticated using (
    (select auth.uid()) is not null
    and lower(coalesce((select auth.jwt()) ->> 'email','')) = 'info@greentaxikw.com'
  );
create policy "Green Top admin announcement update" on public.portal_announcements
  for update to authenticated using (
    (select auth.uid()) is not null
    and lower(coalesce((select auth.jwt()) ->> 'email','')) = 'info@greentaxikw.com'
  ) with check (
    (select auth.uid()) is not null
    and lower(coalesce((select auth.jwt()) ->> 'email','')) = 'info@greentaxikw.com'
  );
-- Restrictive guard protects updates even if another policy is added later.
create policy "Green Top announcement update guard" on public.portal_announcements
  as restrictive for update to authenticated using (
    (select auth.uid()) is not null
    and lower(coalesce((select auth.jwt()) ->> 'email','')) = 'info@greentaxikw.com'
  ) with check (
    (select auth.uid()) is not null
    and lower(coalesce((select auth.jwt()) ->> 'email','')) = 'info@greentaxikw.com'
  );
insert into public.portal_announcements(id, enabled, message_text) values
(1, true, 'استقبال وتوديع المطار على مدار الساعة ✈️
سيارة خاصة مع سائق بالساعة أو باليوم 🚘
رحلات دولية بين الكويت ودول الخليج 🌍
اشتراكات التوصيل المدرسي والرحلات المنتظمة 🎓
تقييمكم لخدماتنا يساعدنا على تقديم تجربة أفضل ⭐');
