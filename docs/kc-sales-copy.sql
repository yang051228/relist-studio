-- Candidate migration. Apply after isolated PostgreSQL validation.
begin;
create table kc_sales_queue.copy_drafts(
 code text primary key check(code ~ '^(0|[1-9][0-9]{0,5})-C[0-9]{3}-[0-9]{3}$' and right(code,3)<>'000'),
 content jsonb not null check(jsonb_typeof(content)='object' and octet_length(content::text)<=48000),
 revision integer not null default 1 check(revision>0),
 updated_by uuid not null,
 updated_at timestamptz not null default now()
);
alter table kc_sales_queue.copy_drafts enable row level security;
revoke all on kc_sales_queue.copy_drafts from public,anon,authenticated;
grant select,insert,update on kc_sales_queue.copy_drafts to service_role;

-- Drafts survive deselection; only selected items can be read or saved.
-- A stale editor cannot overwrite another operator's revision.
create function public.kc_sales_copy(p_owner uuid,p_action text,p_code text,p_revision integer default null,p_content jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare d kc_sales_queue.copy_drafts%rowtype; cap jsonb; n integer; idx integer; seen integer[]:=array[]::integer[]; title jsonb;
begin
 if p_owner is null or p_action is null or p_action not in ('read','save') or p_code is null or p_code !~ '^(0|[1-9][0-9]{0,5})-C[0-9]{3}-[0-9]{3}$' or right(p_code,3)='000' then raise exception 'Invalid draft request'; end if;
 perform pg_catalog.pg_advisory_xact_lock(71993,13);
 if not exists(select 1 from kc_sales_queue.items where code=p_code) then raise exception 'Not selected'; end if;
 select * into d from kc_sales_queue.copy_drafts where code=p_code;
 if p_action='read' then
  if not found then return pg_catalog.jsonb_build_object('revision',0,'content',null); end if;
  return pg_catalog.jsonb_build_object('revision',d.revision,'content',d.content);
 end if;
 if p_revision is null or p_revision<>coalesce(d.revision,0) then raise exception 'Revision conflict'; end if;
 if p_content is null or jsonb_typeof(p_content)<>'object' or octet_length(p_content::text)>48000 or not (p_content ?& array['title_candidates','photo_captions','full_post_text']) or (select count(*) from pg_catalog.jsonb_object_keys(p_content))<>3 then raise exception 'Invalid draft'; end if;
 if jsonb_typeof(p_content->'title_candidates') is distinct from 'array' or jsonb_typeof(p_content->'photo_captions') is distinct from 'array' or jsonb_typeof(p_content->'full_post_text') is distinct from 'string' then raise exception 'Invalid draft fields'; end if;
 if jsonb_array_length(p_content->'title_candidates')<>3 or length(btrim(p_content->>'full_post_text')) not between 1 and 8000 then raise exception 'Invalid draft text'; end if;
 for title in select value from pg_catalog.jsonb_array_elements(p_content->'title_candidates') loop
  if jsonb_typeof(title)<>'string' or length(btrim(title#>>'{}')) not between 1 and 80 then raise exception 'Invalid title'; end if;
 end loop;
 n:=jsonb_array_length(p_content->'photo_captions');
 if n not between 1 and 4 then raise exception 'Invalid photo count'; end if;
 for cap in select value from pg_catalog.jsonb_array_elements(p_content->'photo_captions') loop
  if jsonb_typeof(cap)<>'object' or not (cap ?& array['image_index','headline','detail']) or (select count(*) from pg_catalog.jsonb_object_keys(cap))<>3 or jsonb_typeof(cap->'image_index') is distinct from 'number' or (cap->>'image_index') !~ '^[0-3]$' or jsonb_typeof(cap->'headline') is distinct from 'string' or jsonb_typeof(cap->'detail') is distinct from 'string' then raise exception 'Invalid caption fields'; end if;
  idx:=(cap->>'image_index')::integer;
  if idx>=n or idx=any(seen) or length(btrim(cap->>'headline')) not between 1 and 24 or length(btrim(cap->>'detail')) not between 1 and 24 or (cap->>'headline') ~ E'[\r\n]' or (cap->>'detail') ~ E'[\r\n]' or btrim(cap->>'headline')=btrim(cap->>'detail') then raise exception 'Invalid caption'; end if;
  seen:=array_append(seen,idx);
 end loop;
 insert into kc_sales_queue.copy_drafts(code,content,updated_by) values(p_code,p_content,p_owner)
 on conflict(code) do update set content=excluded.content,revision=kc_sales_queue.copy_drafts.revision+1,updated_by=excluded.updated_by,updated_at=now()
 returning * into d;
 return pg_catalog.jsonb_build_object('revision',d.revision,'content',d.content);
end $$;
revoke all on function public.kc_sales_copy(uuid,text,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.kc_sales_copy(uuid,text,text,integer,jsonb) to service_role;
commit;
