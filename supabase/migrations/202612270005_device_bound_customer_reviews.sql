-- Add a device-bound, no-OTP review path for newly secured invoices.
-- Existing review rows and the legacy public review form remain unchanged.
alter table public.customer_reviews
  add column if not exists invoice_id uuid references public.invoices(id) on delete set null,
  add column if not exists device_token_hash text
    check (device_token_hash is null or device_token_hash ~ '^[a-f0-9]{64}$');

create unique index if not exists customer_reviews_invoice_id_unique
  on public.customer_reviews (invoice_id)
  where invoice_id is not null;

create or replace function public.get_invoice_review_status(
  p_invoice_id uuid,
  p_device_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_review public.customer_reviews%rowtype;
begin
  if p_invoice_id is null or p_device_token_hash is null
    or p_device_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception using errcode = '22023', message = 'invalid_review_context';
  end if;

  if not exists (
    select 1 from public.invoices i
    where i.id = p_invoice_id and i.security_mode = 'role_v1'
  ) then
    raise exception using errcode = '22023', message = 'invalid_review_invoice';
  end if;

  select * into v_review
  from public.customer_reviews
  where invoice_id = p_invoice_id
  limit 1;

  if not found then
    return jsonb_build_object('status', 'available');
  end if;

  if v_review.device_token_hash = p_device_token_hash then
    return jsonb_build_object(
      'status', 'same_device',
      'review', jsonb_build_object(
        'overall_rating', v_review.overall_rating,
        'punctuality_rating', v_review.punctuality_rating,
        'captain_rating', v_review.captain_rating,
        'car_rating', v_review.car_rating,
        'booking_rating', v_review.booking_rating,
        'extra_charge', v_review.extra_charge,
        'extra_charge_details', v_review.extra_charge_details,
        'off_platform_offer', v_review.off_platform_offer,
        'off_platform_details', v_review.off_platform_details,
        'use_again', v_review.use_again,
        'recommend', v_review.recommend,
        'discovery_source', v_review.discovery_source,
        'notes', v_review.notes,
        'created_at', v_review.created_at
      )
    );
  end if;

  return jsonb_build_object('status', 'already_submitted');
end;
$function$;

create or replace function public.submit_invoice_review(
  p_invoice_id uuid,
  p_device_token_hash text,
  p_phone text,
  p_overall_rating smallint,
  p_punctuality_rating smallint,
  p_captain_rating smallint,
  p_car_rating smallint,
  p_booking_rating smallint,
  p_extra_charge boolean,
  p_extra_charge_details text,
  p_off_platform_offer boolean,
  p_off_platform_details text,
  p_use_again text,
  p_recommend text,
  p_discovery_source text,
  p_notes text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  normalized_phone text;
  review_id uuid;
begin
  normalized_phone := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');

  if p_invoice_id is null or p_device_token_hash is null
    or p_device_token_hash !~ '^[a-f0-9]{64}$'
    or not exists (
      select 1 from public.invoices i
      where i.id = p_invoice_id and i.security_mode = 'role_v1'
    ) then
    raise exception using errcode = '22023', message = 'invalid_review_context';
  end if;

  if normalized_phone !~ '^[0-9]{8,15}$' then
    raise exception using errcode = '22023', message = 'invalid_phone';
  end if;

  if p_overall_rating not between 1 and 5
    or p_punctuality_rating not between 1 and 5
    or p_captain_rating not between 1 and 5
    or p_car_rating not between 1 and 5
    or p_booking_rating not between 1 and 5 then
    raise exception using errcode = '22023', message = 'invalid_rating';
  end if;

  if p_extra_charge is null or p_off_platform_offer is null then
    raise exception using errcode = '22023', message = 'missing_safety_answer';
  end if;

  if p_use_again not in ('yes', 'maybe', 'no') or p_recommend not in ('yes', 'maybe', 'no') then
    raise exception using errcode = '22023', message = 'invalid_choice';
  end if;

  if p_discovery_source is not null
    and p_discovery_source not in ('google', 'website', 'social', 'referral', 'returning', 'other') then
    raise exception using errcode = '22023', message = 'invalid_source';
  end if;

  if char_length(coalesce(p_extra_charge_details, '')) > 500
    or char_length(coalesce(p_off_platform_details, '')) > 500
    or char_length(coalesce(p_notes, '')) > 1500 then
    raise exception using errcode = '22023', message = 'text_too_long';
  end if;

  insert into public.customer_reviews (
    invoice_id, device_token_hash, phone,
    overall_rating, punctuality_rating, captain_rating, car_rating, booking_rating,
    extra_charge, extra_charge_details, off_platform_offer, off_platform_details,
    use_again, recommend, discovery_source, notes
  ) values (
    p_invoice_id, p_device_token_hash, normalized_phone,
    p_overall_rating, p_punctuality_rating, p_captain_rating, p_car_rating, p_booking_rating,
    p_extra_charge,
    case when p_extra_charge then nullif(trim(p_extra_charge_details), '') else null end,
    p_off_platform_offer,
    case when p_off_platform_offer then nullif(trim(p_off_platform_details), '') else null end,
    p_use_again, p_recommend, nullif(trim(p_discovery_source), ''), nullif(trim(p_notes), '')
  )
  returning id into review_id;

  return review_id;
exception
  when unique_violation then
    raise exception using errcode = 'P0001', message = 'review_already_submitted';
end;
$function$;

revoke all on function public.get_invoice_review_status(uuid, text) from public, anon, authenticated;
revoke all on function public.submit_invoice_review(uuid, text, text, smallint, smallint, smallint, smallint, smallint, boolean, text, boolean, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.get_invoice_review_status(uuid, text) to anon, authenticated, service_role;
grant execute on function public.submit_invoice_review(uuid, text, text, smallint, smallint, smallint, smallint, smallint, boolean, text, boolean, text, text, text, text, text) to anon, authenticated, service_role;
