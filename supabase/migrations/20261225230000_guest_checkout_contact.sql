-- Preserve a guest checkout contact address independently of auth.users.
-- Anonymous auth users have no permanent e-mail identity; the order must still
-- be deliverable and e-mail a receipt. Do NOT activate guest purchasing until
-- order-access and RLS policies are reviewed.
begin;
alter table public.orders
  add column if not exists guest_email text null;
comment on column public.orders.guest_email is
  'Unverified contact e-mail supplied during guest checkout; do not use for authentication.';
commit;
