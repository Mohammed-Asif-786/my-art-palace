begin;
create table palace.worker_access (singleton boolean primary key check(singleton), fingerprint bytea not null);
alter table palace.worker_access enable row level security;
revoke all on palace.worker_access from public,anon,authenticated;
create function public.palace_worker(actor_id text,op text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 token text := nullif(current_setting('request.headers',true),'')::jsonb->>'x-palace-worker';
begin
 if token is null or not exists(select 1 from palace.worker_access where fingerprint=sha256(convert_to(token,'UTF8'))) then
  raise insufficient_privilege using message='Worker authentication required';
 end if;
 if op='health' then return jsonb_build_object('ok',exists(select 1 from palace.users where role='admin')); end if;
 return public.palace_operation(actor_id,op,payload);
end $$;
revoke all on function public.palace_worker(text,text,jsonb) from public,authenticated;
grant execute on function public.palace_worker(text,text,jsonb) to anon;
commit;
