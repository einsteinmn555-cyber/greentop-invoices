-- Preserve the structured source payload for new invoices issued through the chat ticket flow.
-- Existing issued invoices and drafts are not modified.
create or replace function public.finish_chat_invoice(
  p_draft uuid,
  p_hash text,
  p_size bigint
)
returns jsonb
language plpgsql
set search_path to ''
as $function$
declare
  t invoice_issuance_private.tickets%rowtype;
  current_payload jsonb;
  new_invoice_id uuid;
begin
  if p_size < 1000 or p_size > 4000000 then
    raise exception 'Invalid document size';
  end if;

  select * into t
  from invoice_issuance_private.tickets
  where draft_id = p_draft
    and secret_hash = p_hash
    and state = 'processing'
    and expires_at > now()
  for update;

  if not found then
    raise exception 'Ticket invalid';
  end if;

  select d.payload into current_payload
  from public.invoice_drafts d
  where d.id = p_draft
    and d.issued_at is null
  for update;

  if not found or current_payload is distinct from t.payload_snapshot then
    raise exception 'Draft changed';
  end if;

  if not exists (
    select 1
    from storage.objects o
    where o.bucket_id = 'invoices'
      and o.name = t.path
      and (o.metadata->>'size')::bigint = p_size
  ) then
    raise exception 'Document not stored';
  end if;

  insert into public.invoices (
    customer_name, customer_email, invoice_number, file_path, file_size,
    notes, secure_token, short_code, is_enabled
  )
  values (
    t.payload_snapshot->>'customer', null, t.payload_snapshot->>'number',
    t.path, p_size, 'قالب '||(t.payload_snapshot->>'type'),
    t.secure_token, t.short_code, true
  )
  returning id into new_invoice_id;

  update public.invoice_drafts
  set issued_at = now(), invoice_id = new_invoice_id
  where id = p_draft;

  update invoice_issuance_private.tickets
  set state = 'issued', completed_at = now()
  where draft_id = p_draft;

  return jsonb_build_object(
    'number', t.payload_snapshot->>'number',
    'short_code', t.short_code,
    'invoice_id', new_invoice_id
  );
end;
$function$;
