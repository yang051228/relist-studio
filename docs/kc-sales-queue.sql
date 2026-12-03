-- Candidate migration; apply after isolated tests. No changes to existing products.
begin;
create schema kc_sales_queue;
revoke all on schema kc_sales_queue from public,anon,authenticated;
grant usage on schema kc_sales_queue to service_role;
create table kc_sales_queue.items(
 code text primary key check(code ~ '^(0|[1-9][0-9]{0,5})-C[0-9]{3}-[0-9]{3}$' and right(code,3)<>'000'),
 selected_by uuid not null,
 selected_at timestamptz not null default now()
);
alter table kc_sales_queue.items enable row level security;
revoke all on kc_sales_queue.items from public,anon,authenticated;
grant select,insert,delete on kc_sales_queue.items to service_role;
-- Server must verify a fresh eligible inventory item before invoking 'select'.
-- Explicit select/remove, never toggle, makes retries idempotent.
create function public.kc_sales_queue(p_owner uuid,p_action text,p_code text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if p_owner is null or p_action is null or p_action not in ('list','select','remove') then raise exception 'Invalid sales request'; end if;
 if p_action<>'list' and (p_code is null or p_code !~ '^(0|[1-9][0-9]{0,5})-C[0-9]{3}-[0-9]{3}$' or right(p_code,3)='000') then raise exception 'Invalid code'; end if;
 perform pg_catalog.pg_advisory_xact_lock(71993,13);
 if p_action='select' then
  if not exists(select 1 from kc_sales_queue.items where code=p_code) then
   if (select count(*) from kc_sales_queue.items)>=30 then raise exception 'Queue full'; end if;
   insert into kc_sales_queue.items(code,selected_by) values(p_code,p_owner);
  end if;
 elsif p_action='remove' then
  delete from kc_sales_queue.items where code=p_code;
 end if;
 select coalesce(jsonb_agg(code order by selected_at,code),'[]'::jsonb) into result from kc_sales_queue.items;
 return result;
end $$;
revoke all on function public.kc_sales_queue(uuid,text,text) from public,anon,authenticated;
grant execute on function public.kc_sales_queue(uuid,text,text) to service_role;
commit;
