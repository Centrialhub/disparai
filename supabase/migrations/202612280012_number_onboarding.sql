-- Unverified number registrations must not reserve the globally unique verified
-- phone identity or receive another company's incoming webhook events.
alter table public.connections add column pending_phone_number_id text;
alter table public.connections add constraint pending_phone_registration check (
  pending_phone_number_id is null or (
    pending_phone_number_id ~ '^[0-9]{1,30}$'
    and phone_number_id is null and status='unverified' and provider='meta'
  )
);
create unique index connection_pending_phone_org on public.connections(organization_id,pending_phone_number_id)
  where pending_phone_number_id is not null;
