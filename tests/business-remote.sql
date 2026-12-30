-- Run only against the configured development project. All fixtures roll back.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid();
 sa uuid:=gen_random_uuid(); sb uuid:=gen_random_uuid(); sc uuid:=gen_random_uuid(); o jsonb; ok boolean; admin_owner text; key text;
begin
 insert into auth.users(id,email,email_confirmed_at,aud,role) values
 (a,a||'@example.invalid',now(),'authenticated','authenticated'),
 (b,b||'@example.invalid',now(),'authenticated','authenticated'),
 (admin_id,admin_id||'@example.invalid',now(),'authenticated','authenticated');
 insert into auth.sessions(id,user_id) values(sa,a),(sb,b),(sc,admin_id);
 select id into admin_owner from palace.users where role='admin';
 -- Test admin link without altering real records, using an isolated test transaction.
 insert into palace.auth_links values(admin_id,admin_owner);
 if has_table_privilege('authenticated','palace.orders','select') or has_function_privilege('anon','public.palace_business(text,jsonb)','execute') then raise exception 'Direct grant regression'; end if;
 perform set_config('request.jwt.claims',json_build_object('sub',a,'session_id',sa,'aal','aal1')::text,true);
 if public.palace_business('account','{}')->>'role'<>'customer' then raise exception 'New user role'; end if;
 o:=public.palace_business('create','{"name":"Test portrait","phone":"9876543210","faces":2,"size":"A4","total":1,"role":"admin"}');
 key:=o->>'photo_key';
 if (o->>'total')::int<>(select rate*2 from palace.prices where size='A4') then raise exception 'Price tampering'; end if;
 if not palace.photo_access(key,true) then raise exception 'Owner upload denied'; end if;
 begin perform public.palace_business('finish',o); raise exception 'Missing photo accepted'; exception when raise_exception then if sqlerrm<>'Photo upload required' then raise; end if; end;
 -- Object metadata is transactional and represents a completed storage API upload for policy tests.
 insert into storage.objects(bucket_id,name) values('palace-references',key);
 perform public.palace_business('finish',o);
 if palace.photo_access(key,true) then raise exception 'Overwrite allowed'; end if;
 if not palace.photo_access(key,false) then raise exception 'Owner read denied'; end if;
 perform set_config('request.jwt.claims',json_build_object('sub',b,'session_id',sb,'aal','aal1')::text,true);
 perform public.palace_business('account','{}');
 if public.palace_business('orders','{}')<>'[]' or palace.photo_access(key,false) or palace.photo_access(key,true) then raise exception 'Cross-account exposure'; end if;
 begin perform public.palace_business('history',o); raise exception 'Unauthorized history'; exception when insufficient_privilege then null; end;
 begin perform public.palace_business('price','{"size":"A4","rate":1}'); raise exception 'Unauthorized price'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims',json_build_object('sub',admin_id,'session_id',sc,'aal','aal1')::text,true);
 begin perform public.palace_business('orders','{}'); raise exception 'Missing MFA accepted'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims',json_build_object('sub',admin_id,'session_id',sc,'aal','aal2')::text,true);
 if not palace.photo_access(key,false) then raise exception 'Admin read denied'; end if;
 perform public.palace_business('status',o||'{"status":"reviewing"}');
 perform public.palace_business('payment',o||'{"amount":100,"reference":"test"}');
 if (select count(*) from palace.ledger where order_id=(o->>'id')::uuid)<>1 then raise exception 'Payment record missing'; end if;
 begin perform public.palace_business('payment',o||'{"amount":10000000,"reference":"test"}'); raise exception 'Overpayment accepted'; exception when raise_exception then if sqlerrm<>'Amount exceeds balance' then raise; end if; end;
 delete from auth.sessions where id=sc;
 if palace.verified_uid() is not null then raise exception 'Revoked session accepted'; end if;
end $$;
rollback;
select 'PASS: customer isolation, server pricing, private photos, admin MFA, payment balance, revoked session' as test_result;
