-- Link newly issued invoices to their structured source data for the captain view.
-- Existing drafts remain untouched and unlinked.
alter table public.invoice_drafts
  add column if not exists invoice_id uuid references public.invoices(id) on delete set null;

create unique index if not exists invoice_drafts_invoice_id_unique
  on public.invoice_drafts (invoice_id)
  where invoice_id is not null;

comment on column public.invoice_drafts.invoice_id is
  'Links a newly issued invoice to its structured source payload; historical drafts may remain null.';
