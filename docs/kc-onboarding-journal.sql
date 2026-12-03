-- Candidate migration: apply only after isolated PostgreSQL verification.
begin;
create table kc_onboarding.registration_journal(
 request_id uuid primary key references kc_onboarding.reservations(request_id),
 state text not null default 'idle' check(state in ('idle','photo_pending','sheet_pending','complete')),
 lease_token uuid,
 photo_id text,
 sheet_row integer check(sheet_row between 6 and 1017),
 updated_at timestamptz not null default now(),
 check(state <> 'complete' or (photo_id is not null and sheet_row is not null))
);
alter table kc_onboarding.registration_journal enable row level security;
revoke all on kc_onboarding.registration_journal from public,anon,authenticated;
grant select,insert,update on kc_onboarding.registration_journal to service_role;
-- A non-expiring lease intentionally requires reconciliation after a process crash.
-- Expiry alone cannot prove that an external Google write has stopped.
create unique index registration_single_active_lease
 on kc_onboarding.registration_journal ((true)) where lease_token is not null;

create function public.kc_registration_journal(p_owner uuid,p_request uuid,p_token uuid,p_action text,p_photo text default null,p_row integer default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j kc_onboarding.registration_journal%rowtype;
begin
 if p_owner is null or p_request is null or p_token is null or p_action is null then raise exception 'Invalid journal request'; end if;
 perform pg_catalog.pg_advisory_xact_lock(71993,12);
 if not exists(select 1 from kc_onboarding.reservations r where r.request_id=p_request and r.owner_id=p_owner) then raise exception 'Reservation not found'; end if;
 if p_action='acquire' then
  insert into kc_onboarding.registration_journal(request_id) values(p_request) on conflict(request_id) do nothing;
 end if;
 select * into j from kc_onboarding.registration_journal where request_id=p_request for update;
 if not found then raise exception 'Journal not found'; end if;
 if p_action='acquire' then
  if j.lease_token is not null and j.lease_token<>p_token then raise exception 'Registration locked; reconcile first'; end if;
  if exists(select 1 from kc_onboarding.registration_journal x where x.request_id<>p_request and (x.lease_token is not null or x.state in ('photo_pending','sheet_pending'))) then raise exception 'Another registration requires reconciliation'; end if;
  update kc_onboarding.registration_journal set lease_token=p_token,updated_at=now() where request_id=p_request returning * into j;
 else
  if j.lease_token is distinct from p_token then raise exception 'Invalid lease'; end if;
  case p_action
   when 'inspect' then null;
   when 'release' then
    update kc_onboarding.registration_journal set lease_token=null,updated_at=now() where request_id=p_request returning * into j;
   when 'intent_photo' then
    if j.state<>'idle' or j.photo_id is not null then raise exception 'Invalid photo transition'; end if;
    update kc_onboarding.registration_journal set state='photo_pending',updated_at=now() where request_id=p_request returning * into j;
   when 'resolve_photo' then
    if j.state<>'photo_pending' or p_photo is null or length(p_photo) not between 1 and 200 then raise exception 'Invalid photo evidence'; end if;
    update kc_onboarding.registration_journal set state='idle',photo_id=p_photo,updated_at=now() where request_id=p_request returning * into j;
   when 'intent_sheet' then
    if j.state<>'idle' or j.photo_id is null or p_row is null or p_row not between 6 and 1017 then raise exception 'Invalid sheet transition'; end if;
    update kc_onboarding.registration_journal set state='sheet_pending',sheet_row=p_row,updated_at=now() where request_id=p_request returning * into j;
   when 'complete' then
    if p_photo is null or length(p_photo) not between 1 and 200 or p_row is null or p_row not between 6 and 1017 or (j.photo_id is not null and j.photo_id<>p_photo) or (j.sheet_row is not null and j.sheet_row<>p_row) then raise exception 'Invalid completion evidence'; end if;
    update kc_onboarding.registration_journal set state='complete',photo_id=p_photo,sheet_row=p_row,updated_at=now() where request_id=p_request returning * into j;
   else raise exception 'Unknown journal action';
  end case;
 end if;
 return pg_catalog.jsonb_build_object('state',j.state,'photoId',j.photo_id,'rowNumber',j.sheet_row,'active',j.lease_token is not null);
end $$;
revoke all on function public.kc_registration_journal(uuid,uuid,uuid,text,text,integer) from public,anon,authenticated;
grant execute on function public.kc_registration_journal(uuid,uuid,uuid,text,text,integer) to service_role;
commit;
