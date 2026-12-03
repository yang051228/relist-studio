\set ON_ERROR_STOP on
do $$
declare a text;b text;i integer;
begin
 a:=kc_test.reserve(99,'C999','00000000-0000-0000-0000-000000000001');
 b:=kc_test.reserve(99,'C999','00000000-0000-0000-0000-000000000002');
 if a<>'99-C999-003' or b<>'99-C999-004' then raise exception 'sequence failed'; end if;
 if kc_test.reserve(99,'C999','00000000-0000-0000-0000-000000000001')<>a then raise exception 'retry failed'; end if;
 for i in 1..20 loop
  if not kc_test.acquire_quota() then raise exception 'early limit'; end if;
 end loop;
 if kc_test.acquire_quota() then raise exception 'quota exceeded'; end if;
 update kc_test.quota_events set occurred_at=clock_timestamp()-interval '61 seconds';
 if not kc_test.acquire_quota() then raise exception 'expiry failed'; end if;
end $$;
