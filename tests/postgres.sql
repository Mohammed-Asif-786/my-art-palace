-- Disposable CI database only.
create role anon;
create role authenticated;
create role service_role;
\ir ../supabase/migrations/202612300001_art_palace.sql
do $$
declare
 oid text:='12345678-0000-4000-8000-000000000001';
 args jsonb:=jsonb_build_object('id',oid,'name','Demo','phone','0000000000','size','A4','faces',2,'instructions','','total',1000);
begin
 assert not has_function_privilege('anon','public.palace_operation(text,text,jsonb)','execute');
 assert not has_function_privilege('authenticated','public.palace_operation(text,text,jsonb)','execute');
 assert has_function_privilege('service_role','public.palace_operation(text,text,jsonb)','execute');
 assert public.palace_operation('first','account','{}')->>'role'='customer';
 update palace.users set role='admin' where id='first';
 perform public.palace_operation('second','create',args);
 assert public.palace_operation('second','count','{}')='1'::jsonb;
 assert public.palace_operation('other','orders','{}')='[]'::jsonb;
 assert public.palace_operation('other','order',args) is null;
 assert public.palace_operation('first','orders','{}')->0->>'total'='1000';
 perform public.palace_operation('first','update',args||'{"status":"reviewing"}'::jsonb);
 assert jsonb_array_length(public.palace_operation('second','events',args))=2;
 perform public.palace_operation('second','recall','{"concept":93,"recalled":true}');
 assert public.palace_operation('second','progress','{}')->0->>'concept'='93';
 assert public.palace_operation('other','progress','{}')='[]'::jsonb;
end $$;
