-- Run only against disposable PostgreSQL CI. Never run against a hosted database.
\set ON_ERROR_STOP on
do $$ begin if current_database() <> 'kc_test' or current_user <> 'kc_test' then raise exception 'isolated CI only'; end if; end $$;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
\ir ../../docs/kc-onboarding-reservation.sql
do $$
declare owner_id uuid:='00000000-0000-4000-8000-000000000001'; request_id uuid:='00000000-0000-4000-8000-000000000002'; f text:=repeat('a',64); n text; rejected boolean;
begin
 if has_function_privilege('anon','public.kc_reserve_onboarding(uuid,uuid,integer,text,integer,text)','EXECUTE') or has_function_privilege('authenticated','public.kc_reserve_onboarding(uuid,uuid,integer,text,integer,text)','EXECUTE') or not has_function_privilege('service_role','public.kc_reserve_onboarding(uuid,uuid,integer,text,integer,text)','EXECUTE') then raise exception 'incorrect function grants'; end if;
 if has_schema_privilege('authenticated','kc_onboarding','USAGE') then raise exception 'incorrect schema grants'; end if;
 n:=public.kc_reserve_onboarding(owner_id,request_id,9,'C999',10,f);
 if n<>'9-C999-011' then raise exception 'incorrect starting serial'; end if;
 if public.kc_reserve_onboarding(owner_id,request_id,9,'C999',12,f)<>n then raise exception 'idempotency failure'; end if;
 rejected:=false;
 begin perform public.kc_reserve_onboarding(owner_id,request_id,9,'C999',10,repeat('b',64)); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'fingerprint mismatch accepted'; end if;
 rejected:=false;
 begin perform public.kc_reserve_onboarding('00000000-0000-4000-8000-000000000003',request_id,9,'C999',10,f); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'owner mismatch accepted'; end if;
 rejected:=false;
 begin perform public.kc_reserve_onboarding(owner_id,'00000000-0000-4000-8000-000000000004',9,'C999',999,f); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'sequence overflow accepted'; end if;
end $$;
set role service_role;
select public.kc_reserve_onboarding('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000005',9,'C999',12,repeat('a',64));
reset role;
