-- Candidate migration; not applied automatically. Server-only reservation ledger.
begin;
create schema kc_onboarding;
revoke all on schema kc_onboarding from public, anon, authenticated;
create table kc_onboarding.reservations (
 request_id uuid primary key,
 owner_id uuid not null,
 box integer not null check(box between 0 and 999999),
 customer text not null check(customer ~ '^C[0-9]{3}$'),
 serial integer not null check(serial between 1 and 999),
 fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
 created_at timestamptz not null default now(),
 unique(box,customer,serial)
);
alter table kc_onboarding.reservations enable row level security;
revoke all on kc_onboarding.reservations from public, anon, authenticated;
grant usage on schema kc_onboarding to service_role;
grant select,insert on kc_onboarding.reservations to service_role;
-- p_floor comes exclusively from fresh server-side Sheets/Drive inspection.
-- Reservation numbers are never recycled, even after abandonment.
create function public.kc_reserve_onboarding(p_owner uuid,p_request uuid,p_box integer,p_customer text,p_floor integer,p_fingerprint text)
returns text language plpgsql security invoker set search_path='' as $$
declare r kc_onboarding.reservations%rowtype; n integer;
begin
 if p_owner is null or p_request is null or p_box is null or p_box not between 0 and 999999
 or p_customer is null or p_customer !~ '^C[0-9]{3}$'
 or p_floor is null or p_floor not between 0 and 999
 or p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$' then
  raise exception 'Invalid reservation';
 end if;
 -- Serialize all reservations, including repeated request IDs with different prefixes.
 perform pg_catalog.pg_advisory_xact_lock(71993,11);
 select * into r from kc_onboarding.reservations where request_id=p_request;
 if found then
  if r.owner_id<>p_owner or r.box<>p_box or r.customer<>p_customer or r.fingerprint<>p_fingerprint then raise exception 'Reservation conflict'; end if;
  return r.box::text||'-'||r.customer||'-'||pg_catalog.lpad(r.serial::text,3,'0');
 end if;
 select greatest(p_floor,coalesce(max(serial),0))+1 into n from kc_onboarding.reservations where box=p_box and customer=p_customer;
 if n>999 then raise exception 'Sequence exhausted'; end if;
 insert into kc_onboarding.reservations(request_id,owner_id,box,customer,serial,fingerprint) values(p_request,p_owner,p_box,p_customer,n,p_fingerprint);
 return p_box::text||'-'||p_customer||'-'||pg_catalog.lpad(n::text,3,'0');
end $$;
revoke all on function public.kc_reserve_onboarding(uuid,uuid,integer,text,integer,text) from public,anon,authenticated;
grant execute on function public.kc_reserve_onboarding(uuid,uuid,integer,text,integer,text) to service_role;
commit;
