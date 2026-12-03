-- ISOLATED POSTGRES TEST ONLY. Do not apply to production.
begin;
create schema kc_test;
revoke all on schema kc_test from public;
create table kc_test.counters (
 box integer not null check(box between 0 and 999999),
 customer text not null check(customer ~ '^C[0-9]{3}$'),
 last_no integer not null check(last_no between 0 and 999),
 primary key(box,customer)
);
create table kc_test.reservations (
 request_id uuid primary key,
 box integer not null,
 customer text not null,
 serial integer not null check(serial between 1 and 999),
 unique(box,customer,serial)
);
create table kc_test.quota_events (
 id bigint generated always as identity primary key,
 occurred_at timestamptz not null
);
create index on kc_test.quota_events(occurred_at);
create function kc_test.reserve(p_box integer,p_customer text,p_request uuid)
returns text language plpgsql security invoker set search_path='' as $$
declare r kc_test.reservations%rowtype; n integer;
begin
 if p_box is distinct from 99 or p_customer is distinct from 'C999' or p_request is null then raise exception 'synthetic test only'; end if;
 -- All reservation transactions share one lock, including retries.
 perform pg_catalog.pg_advisory_xact_lock(71993,1);
 select * into r from kc_test.reservations where request_id=p_request;
 if found then
   if r.box<>p_box or r.customer<>p_customer then raise exception 'idempotency conflict'; end if;
   return r.box::text||'-'||r.customer||'-'||pg_catalog.lpad(r.serial::text,3,'0');
 end if;
 -- Seed from the existing synthetic inventory, never from a client-provided maximum.
 insert into kc_test.counters values(p_box,p_customer,2) on conflict do nothing;
 update kc_test.counters set last_no=last_no+1 where box=p_box and customer=p_customer and last_no<999 returning last_no into n;
 if not found then raise exception 'sequence exhausted'; end if;
 insert into kc_test.reservations values(p_request,p_box,p_customer,n);
 return p_box::text||'-'||p_customer||'-'||pg_catalog.lpad(n::text,3,'0');
end $$;
create function kc_test.acquire_quota()
returns boolean language plpgsql security invoker set search_path='' as $$
declare t timestamptz;
begin
 perform pg_catalog.pg_advisory_xact_lock(71993,2);
 t:=pg_catalog.clock_timestamp();
 delete from kc_test.quota_events where occurred_at<=t-interval '60 seconds';
 if (select count(*) from kc_test.quota_events)>=20 then return false; end if;
 insert into kc_test.quota_events(occurred_at) values(t);
 return true;
end $$;
revoke all on all tables in schema kc_test from public;
revoke all on all functions in schema kc_test from public;
commit;
