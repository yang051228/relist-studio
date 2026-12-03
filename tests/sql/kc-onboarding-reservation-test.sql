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

-- Journal validation uses only the disposable reservations created above.
\ir ../../docs/kc-onboarding-journal.sql
do $$
declare o uuid:='00000000-0000-4000-8000-000000000001'; r uuid:='00000000-0000-4000-8000-000000000002'; r2 uuid:='00000000-0000-4000-8000-000000000005'; t uuid:='00000000-0000-4000-8000-000000000011'; t2 uuid:='00000000-0000-4000-8000-000000000012'; s jsonb; rejected boolean;
begin
 if has_function_privilege('anon','public.kc_registration_journal(uuid,uuid,uuid,text,text,integer)','EXECUTE') or has_function_privilege('authenticated','public.kc_registration_journal(uuid,uuid,uuid,text,text,integer)','EXECUTE') or not has_function_privilege('service_role','public.kc_registration_journal(uuid,uuid,uuid,text,text,integer)','EXECUTE') then raise exception 'Journal grants invalid'; end if;
 s:=public.kc_registration_journal(o,r,t,'acquire');
 if s->>'state'<>'idle' or s->>'active'<>'true' then raise exception 'Acquire failed'; end if;
 rejected:=false;
 begin perform public.kc_registration_journal(o,r2,t2,'acquire'); exception when raise_exception or unique_violation then rejected:=true; end;
 if not rejected then raise exception 'Concurrent registration accepted'; end if;
 rejected:=false;
 begin perform public.kc_registration_journal(o,r,t2,'release'); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Foreign lease released'; end if;
 perform public.kc_registration_journal(o,r,t,'intent_photo');
 perform public.kc_registration_journal(o,r,t,'release');
 rejected:=false;
 begin perform public.kc_registration_journal(o,r2,t2,'acquire'); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Unresolved intent failed to block other request'; end if;
 s:=public.kc_registration_journal(o,r,t2,'acquire');
 if s->>'state'<>'photo_pending' then raise exception 'Lost durable intent'; end if;
 perform public.kc_registration_journal(o,r,t2,'resolve_photo','fixture-photo');
 perform public.kc_registration_journal(o,r,t2,'intent_sheet',null,7);
 s:=public.kc_registration_journal(o,r,t2,'complete','fixture-photo',7);
 if s->>'state'<>'complete' or s->>'rowNumber'<>'7' then raise exception 'Completion failed'; end if;
 perform public.kc_registration_journal(o,r,t2,'release');
 perform public.kc_registration_journal(o,r2,t,'acquire');
 perform public.kc_registration_journal(o,r2,t,'release');
end $$;
set role service_role;
select public.kc_registration_journal('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000013','acquire');
select public.kc_registration_journal('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000013','release');
reset role;

\ir ../../docs/kc-sales-queue.sql
do $$
declare o uuid:='00000000-0000-4000-8000-000000000001'; o2 uuid:='00000000-0000-4000-8000-000000000002'; result jsonb; rejected boolean; n integer;
begin
 if has_function_privilege('anon','public.kc_sales_queue(uuid,text,text)','EXECUTE') or has_function_privilege('authenticated','public.kc_sales_queue(uuid,text,text)','EXECUTE') or not has_function_privilege('service_role','public.kc_sales_queue(uuid,text,text)','EXECUTE') then raise exception 'Sales queue grants invalid'; end if;
 if public.kc_sales_queue(o,'list')<>'[]'::jsonb then raise exception 'Queue not empty'; end if;
 perform public.kc_sales_queue(o,'select','9-C999-001');
 result:=public.kc_sales_queue(o2,'select','9-C999-001');
 if jsonb_array_length(result)<>1 then raise exception 'Duplicate selection'; end if;
 if public.kc_sales_queue(o2,'list')<>result then raise exception 'Shared queue mismatch'; end if;
 for n in 2..30 loop perform public.kc_sales_queue(o,'select','9-C999-'||lpad(n::text,3,'0')); end loop;
 rejected:=false;
 begin perform public.kc_sales_queue(o,'select','9-C999-031'); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Queue overflow accepted'; end if;
 perform public.kc_sales_queue(o2,'remove','9-C999-001');
 result:=public.kc_sales_queue(o2,'remove','9-C999-001');
 if jsonb_array_length(result)<>29 then raise exception 'Repeated removal changed queue'; end if;
 rejected:=false;
 begin perform public.kc_sales_queue(o,'select','9-C999-000'); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Invalid serial accepted'; end if;
end $$;
set role service_role;
select public.kc_sales_queue('00000000-0000-4000-8000-000000000001','list');
reset role;

\ir ../../docs/kc-sales-copy.sql
do $$
declare o uuid:='00000000-0000-4000-8000-000000000001'; o2 uuid:='00000000-0000-4000-8000-000000000002'; c text:='9-C999-002'; d jsonb:='{"title_candidates":["첫번째","두번째","세번째"],"photo_captions":[{"image_index":0,"headline":"포근한 니트","detail":"귀여운 디테일"}],"full_post_text":"판매 게시글"}'::jsonb; result jsonb; rejected boolean;
begin
 if has_function_privilege('anon','public.kc_sales_copy(uuid,text,text,integer,jsonb)','EXECUTE') or has_function_privilege('authenticated','public.kc_sales_copy(uuid,text,text,integer,jsonb)','EXECUTE') or not has_function_privilege('service_role','public.kc_sales_copy(uuid,text,text,integer,jsonb)','EXECUTE') then raise exception 'Copy grants invalid'; end if;
 if public.kc_sales_copy(o,'read',c)->>'revision'<>'0' then raise exception 'New draft must start at zero'; end if;
 result:=public.kc_sales_copy(o,'save',c,0,d);
 if result->>'revision'<>'1' or result->'content'<>d then raise exception 'First save failed'; end if;
 if public.kc_sales_copy(o2,'read',c)<>result then raise exception 'Shared read mismatch'; end if;
 rejected:=false;
 begin perform public.kc_sales_copy(o2,'save',c,0,d); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Stale revision accepted'; end if;
 rejected:=false;
 begin perform public.kc_sales_copy(o,'save',c,1,jsonb_set(d,'{photo_captions,0,detail}','"포근한 니트"')); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Duplicate photo caption accepted'; end if;
 result:=public.kc_sales_copy(o2,'save',c,1,jsonb_set(d,'{full_post_text}','"수정된 게시글"'));
 if result->>'revision'<>'2' then raise exception 'Second save failed'; end if;
 perform public.kc_sales_queue(o,'remove',c);
 rejected:=false;
 begin perform public.kc_sales_copy(o,'read',c); exception when raise_exception then rejected:=true; end;
 if not rejected then raise exception 'Deselected draft accessible'; end if;
 perform public.kc_sales_queue(o,'select',c);
 if public.kc_sales_copy(o,'read',c)<>result then raise exception 'Draft lost after reselection'; end if;
end $$;
set role service_role;
select public.kc_sales_copy('00000000-0000-4000-8000-000000000001','read','9-C999-002');
reset role;
