begin;
-- Additive upgrade. Existing Sites users, order history, and photos stay intact.
create table palace.auth_links(
 auth_id uuid primary key references auth.users(id) on delete cascade,
 owner_id text not null unique references palace.users(id)
);
create table palace.prices(size text primary key check(size in ('A6','A5','A4','A3','A2','Custom')),
 rate integer check(rate between 0 and 1000000), check((size='Custom')=(rate is null)));
insert into palace.prices values('A6',250),('A5',350),('A4',500),('A3',1000),('A2',1500),('Custom',null);
create table palace.artworks(id uuid primary key default gen_random_uuid(),title text not null check(length(title) between 1 and 100),
 category text not null check(category in ('Single','Couple','Friends','Family')),
 file_key text not null unique, source text not null check(source in ('repository','storage')),
 visible boolean not null default false, created_at timestamptz not null default now());
insert into palace.artworks(title,category,file_key,source,visible) values
 ('Couple · A4','Couple','couple.jpeg','repository',true),
 ('Family · A2','Family','family.jpeg','repository',true),
 ('Friends · A4','Friends','friendship-1.jpeg','repository',true),
 ('Friends · A5','Friends','friendship-2.jpeg','repository',true),
 ('Couple · A3','Couple','couple3.jpeg','repository',true),
 ('Individual · A6','Single','individual.jpeg','repository',true),
 ('Baby portrait · A4','Single','baby1.jpeg','repository',true);
alter table palace.orders add column photo_backend text not null default 'legacy' check(photo_backend in ('legacy','supabase'));
alter table palace.orders add column photo_ready boolean not null default true;
alter table palace.orders add column delivery_address text not null default '' check(length(delivery_address)<=1000);
alter table palace.orders add column due_date date;
create table palace.ledger(id uuid primary key default gen_random_uuid(),order_id uuid references palace.orders(id),
 kind text not null check(kind in ('payment','refund','expense')),amount integer not null check(amount between 1 and 10000000),
 reference text not null check(length(reference) between 1 and 200),actor text not null references palace.users(id),at timestamptz not null default now(),
 check(order_id is not null or kind='expense'));
create index palace_ledger_order on palace.ledger(order_id);
alter table palace.auth_links enable row level security;
alter table palace.prices enable row level security;
alter table palace.artworks enable row level security;
alter table palace.ledger enable row level security;
revoke all on all tables in schema palace from public,anon,authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('palace-references','palace-references',false,5242880,array['image/jpeg','image/png']),
       ('palace-gallery','palace-gallery',true,5242880,array['image/jpeg','image/png']);
-- Access helpers are private. Return no record data and trust only verified JWT identity.
create function palace.verified_uid() returns uuid language sql stable security definer set search_path='' as $$
 select u.id from auth.users u join auth.sessions s on s.user_id=u.id
 where u.id=auth.uid() and u.email_confirmed_at is not null
 and s.id::text=auth.jwt()->>'session_id' and (s.not_after is null or s.not_after>now())
 and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
$$;
create function palace.actor() returns text language sql stable security definer set search_path='' as $$
 select l.owner_id from palace.auth_links l where l.auth_id=palace.verified_uid()
$$;
create function palace.admin() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select u.role='admin' from palace.users u where u.id=palace.actor()) and auth.jwt()->>'aal'='aal2',false)
$$;
create function palace.photo_access(k text,write boolean) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from palace.orders o where o.photo_key=k and
 ((o.owner_id=palace.actor() and exists(select 1 from palace.users u where u.id=o.owner_id and u.role='customer')) or palace.admin())
 and (not write or (o.photo_backend='supabase' and not o.photo_ready and o.status='requested') or (palace.admin() and o.photo_backend='legacy')))
$$;
create function palace.gallery_access(k text) returns boolean language sql stable security definer set search_path='' as $$
 select palace.admin() and exists(select 1 from palace.artworks a where a.source='storage' and a.file_key=k and not a.visible)
$$;
revoke all on function palace.verified_uid(),palace.actor(),palace.admin(),palace.photo_access(text,boolean),palace.gallery_access(text) from public,anon,authenticated;
grant usage on schema palace to authenticated;
grant execute on function palace.photo_access(text,boolean),palace.gallery_access(text) to authenticated;
create policy palace_reference_read on storage.objects for select to authenticated using(bucket_id='palace-references' and palace.photo_access(name,false));
create policy palace_reference_insert on storage.objects for insert to authenticated with check(bucket_id='palace-references' and palace.photo_access(name,true));
create policy palace_gallery_upload on storage.objects for insert to authenticated with check(bucket_id='palace-gallery' and palace.gallery_access(name));
-- Gallery metadata is deliberately public. No private user data is returned.
create function public.palace_catalog() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('prices',(select jsonb_agg(to_jsonb(p) order by case size when 'A6' then 1 when 'A5' then 2 when 'A4' then 3 when 'A3' then 4 when 'A2' then 5 else 6 end) from palace.prices p),
 'artworks',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'category',a.category,'file_key',a.file_key,'source',a.source) order by a.created_at) from palace.artworks a where a.visible),'[]'))
$$;
revoke all on function public.palace_catalog() from public,anon,authenticated;
grant execute on function public.palace_catalog() to anon,authenticated;
-- Only the trusted legacy Site's owner may link the verified Supabase account.
create function palace.link_owner(old_actor text,target uuid,site_email text) returns jsonb language plpgsql security definer set search_path='' as $$
declare prior text;
begin
 if not exists(select 1 from palace.users where id=old_actor and role='admin') then raise insufficient_privilege; end if;
 if nullif(site_email,'') is null or not exists(select 1 from auth.users where id=target and email_confirmed_at is not null and lower(email)=lower(site_email)) then
 raise insufficient_privilege using message='Use the same verified email as the owner account'; end if;
 perform 1 from palace.users where id=old_actor for update;
 if exists(select 1 from palace.auth_links where owner_id=old_actor and auth_id<>target) then raise exception 'Owner already linked'; end if;
 select owner_id into prior from palace.auth_links where auth_id=target for update;
 if prior is not null and prior<>old_actor then
 if exists(select 1 from palace.orders where owner_id=prior) or exists(select 1 from palace.progress where owner_id=prior) then raise exception 'Account has existing activity; migration required'; end if;
 update palace.auth_links set owner_id=old_actor where auth_id=target;
 else insert into palace.auth_links values(target,old_actor) on conflict do nothing; end if;
 return '{"ok":true}';
end $$;
revoke all on function palace.link_owner(text,uuid,text) from public,anon,authenticated;
-- Keep legacy backend and its existing credential working.
create or replace function public.palace_worker(actor_id text,op text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 token text := nullif(current_setting('request.headers',true),'')::jsonb->>'x-palace-worker';
begin
 if token is null or not exists(select 1 from palace.worker_access where fingerprint=sha256(convert_to(token,'UTF8'))) then
  raise insufficient_privilege using message='Worker authentication required';
 end if;
 if op='health' then return jsonb_build_object('ok',exists(select 1 from palace.users where role='admin')); end if;
 if op='link_business' then return palace.link_owner(actor_id,(payload->>'auth_id')::uuid,payload->>'site_email'); end if;
 if op='migration_info' then return coalesce((select jsonb_agg(jsonb_build_object('id',id,'key',photo_key)) from palace.orders where photo_backend='legacy'),'[]'); end if;
 if op='migration_done' then
  if exists(select 1 from palace.orders o join storage.objects s on s.name=o.photo_key and s.bucket_id='palace-references' where o.id=(payload->>'id')::uuid and o.photo_backend='legacy') then
   update palace.orders set photo_backend='supabase' where id=(payload->>'id')::uuid;return '{"ok":true}';end if;return '{"ok":false}';
 end if;
 return public.palace_operation(actor_id,op,payload);
end $$;
-- All authenticated operations derive identity from auth.uid. No supplied role, owner
-- or price is trusted. Grant the RPC only, never direct access to the tables.
create function public.palace_business(op text, payload jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=palace.verified_uid(); actor_id text; role_name text; admin_ok boolean; oid uuid; target palace.orders%rowtype; pr integer; n int; v text; amount_int int; remainder bigint; artwork_id uuid;
begin
 if uid is null then raise insufficient_privilege using message='Verified sign-in required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select owner_id into actor_id from palace.auth_links where auth_id=uid;
 if actor_id is null then
  actor_id:='auth:'||uid::text;
  insert into palace.users(id) values(actor_id) on conflict do nothing;
  insert into palace.auth_links values(uid,actor_id);
 end if;
 select role into role_name from palace.users where id=actor_id;
 admin_ok:=palace.admin();
 if op='account' then return jsonb_build_object('role',role_name,'admin_ready',admin_ok,'email',(select email from auth.users where id=uid)); end if;
 if role_name='admin' and not admin_ok then raise insufficient_privilege using message='Administrator two-factor verification required'; end if;
 if op='orders' then
 return coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (
 select o.id,o.name,o.phone,o.email,o.size,o.faces,o.instructions,o.total,o.status,o.created_at,o.photo_backend,o.photo_ready,o.photo_key,o.delivery_address,o.due_date,
 coalesce((select sum(case l.kind when 'payment' then l.amount when 'refund' then -l.amount else 0 end) from palace.ledger l where l.order_id=o.id),0) paid
 from palace.orders o where (admin_ok and o.photo_ready) or o.owner_id=actor_id order by o.created_at desc limit 300) t),'[]'); end if;
 if op='create' then
  if role_name<>'customer' then raise insufficient_privilege; end if;
  n:=(payload->>'faces')::int; v:=payload->>'size';
  select rate into pr from palace.prices where size=v;
  if not found or n is null or n not between 1 and 20 or coalesce(length(trim(payload->>'name')),0) not between 1 and 100
   or coalesce(payload->>'phone','') !~ '^[6-9][0-9]{9}$' or length(coalesce(payload->>'instructions',''))>2000 or length(coalesce(payload->>'address',''))>1000
   then raise exception 'Invalid order information'; end if;
  if (select count(*) from palace.orders where owner_id=actor_id and created_at>now()-interval '1 hour')>=5 then raise exception 'Please wait before creating another order'; end if;
  oid:=gen_random_uuid();
  insert into palace.orders(id,owner_id,name,phone,email,size,faces,instructions,total,photo_key,photo_backend,photo_ready,delivery_address)
  values(oid,actor_id,trim(payload->>'name'),payload->>'phone',(select email from auth.users where id=uid),v,n,coalesce(payload->>'instructions',''),pr*n,'references/'||oid,'supabase',false,coalesce(payload->>'address',''));
  insert into palace.events(order_id,actor,action) values(oid,actor_id,'draft');
  return jsonb_build_object('id',oid,'photo_key','references/'||oid,'total',pr*n);
 end if;
 if op in ('finish','history','status','quote','payment','refund','legacy_copied') then
  oid:=(payload->>'id')::uuid;
  select * into target from palace.orders where id=oid and (owner_id=actor_id or admin_ok) for update;
  if not found then raise insufficient_privilege using message='Order unavailable'; end if;
  if op='history' then return coalesce((select jsonb_agg(jsonb_build_object('action',action,'at',at) order by id) from palace.events where order_id=oid),'[]'); end if;
  if op='finish' then
   if target.photo_backend<>'supabase' then raise exception 'Legacy order'; end if;
   if not target.photo_ready then
    if not exists(select 1 from storage.objects s where s.bucket_id='palace-references' and s.name=target.photo_key) then raise exception 'Photo upload required'; end if;
    update palace.orders set photo_ready=true where id=oid;
    insert into palace.events(order_id,actor,action) values(oid,actor_id,'requested');
   end if;
   return '{"ok":true}';
  end if;
  if not admin_ok then raise insufficient_privilege; end if;
  if op='legacy_copied' then
   if not exists(select 1 from storage.objects s where s.bucket_id='palace-references' and s.name=target.photo_key) then raise exception 'Copy missing'; end if;
   update palace.orders set photo_backend='supabase' where id=oid; return '{"ok":true}';
  end if;
  if not target.photo_ready then raise exception 'Order lacks submitted reference'; end if;
  if op='status' then
   v:=payload->>'status';
   if v is null or not ((target.status='requested' and v in ('reviewing','cancelled')) or (target.status='reviewing' and v in ('confirmed','cancelled')) or (target.status='confirmed' and v in ('completed','cancelled'))) then raise exception 'Invalid status transition'; end if;
   if v in ('confirmed','completed') and target.total is null then raise exception 'Set a quote first'; end if;
   update palace.orders set status=v,due_date=case when payload ? 'due_date' then nullif(payload->>'due_date','')::date else due_date end where id=oid;
   insert into palace.events(order_id,actor,action) values(oid,actor_id,v);
  elsif op='quote' then
   amount_int:=(payload->>'amount')::int;
   if target.status not in ('requested','reviewing') or amount_int is null or amount_int not between 1 and 10000000 or exists(select 1 from palace.ledger where order_id=oid and kind in ('payment','refund')) then raise exception 'Quote cannot be changed'; end if;
   update palace.orders set total=amount_int where id=oid;
   insert into palace.events(order_id,actor,action) values(oid,actor_id,'quote updated');
  else
   amount_int:=(payload->>'amount')::int; v:=trim(payload->>'reference');
   if amount_int is null or amount_int not between 1 and 10000000 or coalesce(length(v),0) not between 1 and 200 then raise exception 'Invalid ledger entry'; end if;
   select coalesce(sum(case kind when 'payment' then amount when 'refund' then -amount else 0 end),0) into remainder from palace.ledger where order_id=oid;
   if (op='payment' and (target.total is null or target.status='cancelled' or remainder+amount_int>target.total)) or (op='refund' and amount_int>remainder) then raise exception 'Amount exceeds balance'; end if;
   insert into palace.ledger(order_id,kind,amount,reference,actor) values(oid,op,amount_int,v,actor_id);
   insert into palace.events(order_id,actor,action) values(oid,actor_id,op||' recorded');
  end if;
  return '{"ok":true}';
 end if;
 if not admin_ok then raise insufficient_privilege; end if;
 case op
 when 'price' then
  pr:=(payload->>'rate')::int;
  if pr is null or pr not between 1 and 1000000 then raise exception 'Invalid price'; end if;
  update palace.prices set rate=pr where size=payload->>'size' and size<>'Custom';
  if not found then raise exception 'Invalid size'; end if;
 when 'all_art' then return (select coalesce(jsonb_agg(to_jsonb(a) order by created_at),'[]') from palace.artworks a);
 when 'art_draft' then
  artwork_id:=gen_random_uuid();
  insert into palace.artworks(id,title,category,file_key,source) values(artwork_id,trim(payload->>'title'),payload->>'category','art/'||artwork_id,'storage');
  return jsonb_build_object('id',artwork_id,'file_key','art/'||artwork_id);
 when 'art_edit' then
  artwork_id:=(payload->>'id')::uuid;
  if (payload->>'visible')::boolean and exists(select 1 from palace.artworks a where a.id=artwork_id and a.source='storage' and not exists(select 1 from storage.objects s where s.bucket_id='palace-gallery' and s.name=a.file_key)) then raise exception 'Upload image first'; end if;
  update palace.artworks set title=trim(payload->>'title'),category=payload->>'category',visible=coalesce((payload->>'visible')::boolean,false) where id=artwork_id;
  if not found then raise exception 'Artwork unavailable'; end if;
 when 'expense' then
  insert into palace.ledger(kind,amount,reference,actor) values('expense',(payload->>'amount')::int,trim(payload->>'reference'),actor_id);
 when 'finance' then
  return jsonb_build_object('payments',(select coalesce(sum(amount),0) from palace.ledger where kind='payment'),
  'refunds',(select coalesce(sum(amount),0) from palace.ledger where kind='refund'),
  'expenses',(select coalesce(sum(amount),0) from palace.ledger where kind='expense'),
  'ledger',(select coalesce(jsonb_agg(to_jsonb(l) order by at desc),'[]') from (select id,order_id,kind,amount,reference,at from palace.ledger order by at desc limit 200) l));
 else raise exception 'Unknown operation';
 end case;
 return '{"ok":true}';
end $$;
revoke all on function public.palace_business(text,jsonb) from public,anon,authenticated;
grant execute on function public.palace_business(text,jsonb) to authenticated;
commit;
