-- Additive one-shot test guard; never modifies existing product records.
begin;
create schema if not exists kc_ai_test;
revoke all on schema kc_ai_test from public, anon, authenticated;
create table kc_ai_test.claim (
 singleton boolean primary key default true check(singleton),
 owner_id uuid not null,
 product_code text not null check(product_code ~ '^\d{1,12}-C\d{1,12}-\d{3}$'),
 claimed_at timestamptz not null default now()
);
alter table kc_ai_test.claim enable row level security;
revoke all on kc_ai_test.claim from public, anon, authenticated, service_role;
grant usage on schema kc_ai_test to service_role;
grant insert,select on kc_ai_test.claim to service_role;
create function public.kc_claim_gemini_test(p_owner uuid,p_code text) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 if p_owner is null or p_code is null or p_code !~ '^\d{1,12}-C\d{1,12}-\d{3}$' then return false; end if;
 insert into kc_ai_test.claim(singleton,owner_id,product_code) values(true,p_owner,p_code) on conflict(singleton) do nothing;
 return found;
end $$;
revoke all on function public.kc_claim_gemini_test(uuid,text) from public,anon,authenticated;
grant execute on function public.kc_claim_gemini_test(uuid,text) to service_role;
commit;
