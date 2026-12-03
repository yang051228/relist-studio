-- Synthetic fixture only. Run in disposable kc_test database.
do $$ begin if current_database() <> 'kc_test' or current_user <> 'kc_test' then raise exception 'isolated CI only'; end if; end $$;
insert into kc_workflow.inventory(owner_id,code,status) values
('00000000-0000-0000-0000-000000000001','99-C999-001','available'),
('00000000-0000-0000-0000-000000000001','99-C999-002','sold'),
('00000000-0000-0000-0000-000000000001','99-C999-003','available');
insert into kc_workflow.selection(owner_id,code,active)
select owner_id,code,true from kc_workflow.inventory;
insert into kc_workflow.photo(owner_id,code,slot,role,digest,bytes)
select owner_id,code,1,case when code='99-C999-003' then 'detail' else 'full' end,repeat('a',64),1024 from kc_workflow.inventory;
do $$
declare o uuid:='00000000-0000-0000-0000-000000000001'; q uuid:='00000000-0000-0000-0000-000000000101';
begin
 if not kc_workflow.claim(o,'99-C999-001',q,'v1') then raise exception 'valid claim rejected'; end if;
 if kc_workflow.claim(o,'99-C999-001',q,'v1') then raise exception 'retry accepted'; end if;
 if kc_workflow.claim(o,'99-C999-001',gen_random_uuid(),'v1') then raise exception 'duplicate manifest accepted'; end if;
 if kc_workflow.claim(o,'99-C999-002',gen_random_uuid(),'v1') then raise exception 'sold item accepted'; end if;
 if kc_workflow.claim(o,'99-C999-003',gen_random_uuid(),'v1') then raise exception 'detail only accepted'; end if;
 if kc_workflow.claim('00000000-0000-0000-0000-000000000002','99-C999-001',gen_random_uuid(),'v1') then raise exception 'foreign owner accepted'; end if;
 update kc_workflow.selection set active=false,revision=revision+1 where owner_id=o and code='99-C999-001';
 if kc_workflow.claim(o,'99-C999-001',gen_random_uuid(),'v2') then raise exception 'inactive selection accepted'; end if;
 update kc_workflow.selection set active=true,revision=revision+1 where owner_id=o and code='99-C999-001';
 begin
 insert into kc_workflow.photo values(o,'99-C999-001',5,'detail',repeat('b',64),1024);
 raise exception 'fifth slot accepted';
 exception when check_violation then null; end;
 begin
 insert into kc_workflow.photo values(o,'99-C999-001',2,'detail',repeat('a',64),1024);
 raise exception 'duplicate photo accepted';
 exception when unique_violation then null; end;
 begin
 insert into kc_workflow.photo values('00000000-0000-0000-0000-000000000002','99-C999-001',2,'detail',repeat('b',64),1024);
 raise exception 'foreign photo accepted';
 exception when foreign_key_violation then null; end;
end $$;
create role kc_untrusted nologin;
do $$ begin
 if has_schema_privilege('kc_untrusted','kc_workflow','USAGE') then raise exception 'unexpected schema access'; end if;
 if has_table_privilege('kc_untrusted','kc_workflow.inventory','SELECT') then raise exception 'unexpected table access'; end if;
 if has_function_privilege('kc_untrusted','kc_workflow.claim(uuid,text,uuid,text)','EXECUTE') then raise exception 'unexpected function access'; end if;
end $$;
-- Temporarily grant schema/table read in disposable DB to test RLS default deny.
grant usage on schema kc_workflow to kc_untrusted;
grant select on kc_workflow.inventory to kc_untrusted;
set role kc_untrusted;
do $$ begin if exists(select 1 from kc_workflow.inventory) then raise exception 'RLS exposed rows'; end if; end $$;
reset role;
revoke select on kc_workflow.inventory from kc_untrusted;
revoke usage on schema kc_workflow from kc_untrusted;
drop role kc_untrusted;
