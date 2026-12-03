-- Isolated PostgreSQL 16 prototype only; NOT a Supabase production migration.
begin;
do $$ begin if current_database() <> 'kc_test' or current_user <> 'kc_test' then raise exception 'isolated CI only'; end if; end $$;
create schema kc_workflow;
revoke all on schema kc_workflow from public;
create table kc_workflow.inventory (
 owner_id uuid not null, code text not null check(code ~ '^99-C999-[0-9]{3}$'),
 revision bigint not null default 1 check(revision>0),
 status text not null check(status in ('available','ready','sold','unknown')),
 primary key(owner_id,code), unique(code)
);
create table kc_workflow.selection (
 owner_id uuid not null, code text not null, active boolean not null default false,
 revision bigint not null default 1 check(revision>0),
 primary key(owner_id,code), foreign key(owner_id,code) references kc_workflow.inventory(owner_id,code)
);
create table kc_workflow.photo (
 owner_id uuid not null, code text not null, slot integer not null check(slot between 1 and 4),
 role text not null check(role in ('full','detail')),
 digest text not null check(digest ~ '^[0-9a-f]{64}$'),
 bytes integer not null check(bytes between 1 and 1048576),
 primary key(owner_id,code,slot), unique(owner_id,code,digest),
 foreign key(owner_id,code) references kc_workflow.inventory(owner_id,code)
);
create table kc_workflow.job (
 request_id uuid primary key, owner_id uuid not null, code text not null,
 inventory_revision bigint not null, selection_revision bigint not null,
 manifest text not null, prompt_version text not null,
 state text not null default 'claimed' check(state in ('claimed','complete','uncertain','cancelled')),
 foreign key(owner_id,code) references kc_workflow.selection(owner_id,code),
 unique(owner_id,code,inventory_revision,selection_revision,manifest,prompt_version)
);
create table kc_workflow.ledger (
 request_id uuid primary key, owner_id uuid not null, code text not null,
 fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
 state text not null check(state in ('pending','verified','uncertain','failed')),
 foreign key(owner_id,code) references kc_workflow.inventory(owner_id,code)
);
create function kc_workflow.claim(p_owner uuid,p_code text,p_request uuid,p_prompt text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare i kc_workflow.inventory%rowtype; s kc_workflow.selection%rowtype; m text; n integer; full_count integer;
begin
 if p_owner is null or p_request is null or p_prompt is null or length(p_prompt) not between 1 and 80 then return false; end if;
 -- Serialize claims with the inventory row; all future writers must use same lock.
 select * into i from kc_workflow.inventory where owner_id=p_owner and code=p_code for update;
 if not found or i.status not in ('available','ready') then return false; end if;
 select * into s from kc_workflow.selection where owner_id=p_owner and code=p_code for update;
 if not found or not s.active then return false; end if;
 select string_agg(slot::text||':'||role||':'||digest||':'||bytes::text,',' order by slot),count(*),count(*) filter(where role='full')
 into m,n,full_count from kc_workflow.photo where owner_id=p_owner and code=p_code;
 if n not between 1 and 4 or full_count=0 then return false; end if;
 insert into kc_workflow.job(request_id,owner_id,code,inventory_revision,selection_revision,manifest,prompt_version)
 values(p_request,p_owner,p_code,i.revision,s.revision,m,p_prompt) on conflict do nothing;
 return found;
end $$;
alter table kc_workflow.inventory enable row level security;
alter table kc_workflow.selection enable row level security;
alter table kc_workflow.photo enable row level security;
alter table kc_workflow.job enable row level security;
alter table kc_workflow.ledger enable row level security;
revoke all on all tables in schema kc_workflow from public;
revoke all on all functions in schema kc_workflow from public;
commit;
