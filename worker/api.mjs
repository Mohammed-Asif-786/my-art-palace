// Identity comes from the managed Sites authentication boundary. Never deploy this
// header-based adapter behind an untrusted public origin. Bootstrap on owner-only Site.
const rates={A6:250,A5:350,A4:500,A3:1000,A2:1500,Custom:null};
const stages=['requested','reviewing','confirmed','completed','cancelled'];
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(message,status=400)=>json({error:message},status);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function phone(s){let d=String(s).replace(/\D/g,'');if(d.length===12&&d.startsWith('91'))d=d.slice(2);return /^[6-9]\d{9}$/.test(d)?d:null}
// Server-only RPC adapter. A failed Supabase request must never switch stores.
function palaceClient(env, id) {
 const url = new URL(env.SUPABASE_URL);
 if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url.origin) || !env.PALACE_WORKER_TOKEN || !env.SUPABASE_PUBLISHABLE_KEY) throw Error('Invalid Supabase configuration');
 return async (op, payload={})=>{
  const response = await fetch(url.origin+'/rest/v1/rpc/palace_worker',{
   method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
   headers:{'Content-Type':'application/json',apikey:env.SUPABASE_PUBLISHABLE_KEY,'x-palace-worker':env.PALACE_WORKER_TOKEN},
   body:JSON.stringify({actor_id:id,op,payload})
  });
  if(!response.ok) throw Error('Database operation failed');
  return response.json();
 };
}
export async function api(req,env){
 try {
 const url=new URL(req.url),p=url.pathname,method=req.method,id=req.headers.get('oai-authenticated-user-id');
 const provider=env.DATABASE_PROVIDER||'d1';
 const ready=Boolean(env.BUCKET&&(provider==='d1'?env.DB:provider==='supabase'&&env.SUPABASE_URL&&env.SUPABASE_PUBLISHABLE_KEY&&env.PALACE_WORKER_TOKEN));
 if(p==='/api/health'&&method==='GET'){const ok=ready&&(provider==='d1'||(await palaceClient(env,'health')('health'))?.ok===true);return json({ok,storage:ready,provider},ok?200:503)}
 if(!id)return fail('Sign in to continue.',401);
 if(!ready)return fail('Studio storage is not configured.',503);
 if(!['GET','HEAD'].includes(method)&&req.headers.get('origin')!==url.origin)return fail('Cross-origin changes are not allowed.',403);
 const rpc=provider==="supabase"?palaceClient(env,id):null;
 const db=env.DB,run=(sql,...args)=>db.prepare(sql).bind(...args);
 // The preview is owner-only at initial deployment. The first signed-in owner
 // becomes administrator atomically; later users are customers.
 if(!rpc)await run("INSERT INTO users(id,role) SELECT ?,CASE WHEN EXISTS(SELECT 1 FROM users WHERE role='admin') THEN 'customer' ELSE 'admin' END WHERE 1 ON CONFLICT(id) DO NOTHING",id).run();
 const {role}=rpc?await rpc('account'):await run('SELECT role FROM users WHERE id=?',id).first();
 const admin=role==='admin';
 if(p==='/api/business/link'&&method==='POST'){
  if(!rpc||!admin)return fail('Existing studio owner permission required.',403);
  const bearer=req.headers.get('authorization'),email=req.headers.get('oai-authenticated-user-email');
  if(!email||!bearer?.startsWith('Bearer '))return fail('Verified account required.',401);
  const res=await fetch(new URL('/auth/v1/user',env.SUPABASE_URL),{headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,Authorization:bearer},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!res.ok)return fail('Sign in to your new account first.',401);
  const user=await res.json();
  if(!user.email_confirmed_at||user.email?.toLowerCase()!==email.toLowerCase()||!user.id)return fail('Use the verified email of the existing studio owner.',403);
  const linked=await rpc('link_business',{auth_id:user.id,site_email:email});
  return linked?.ok?json({ok:true}):fail('This owner account could not be linked.',409);
 }
 if(p==='/api/me'&&method==='GET')return json({role,email:req.headers.get('oai-authenticated-user-email')||'',preview:true});
 if(p==='/api/progress'){
  if(method==='GET'){if(rpc)return json(await rpc('progress'));let a=await run('SELECT concept,recalled FROM progress WHERE owner_id=? ORDER BY concept',id).all();return json(a.results)}
  if(method==='PUT'){let a=await req.json();if(!Number.isInteger(a.concept)||a.concept<1||a.concept>200||typeof a.recalled!=='boolean')return fail('Invalid concept or recall result.');
   if(rpc)return json(await rpc('recall',{concept:a.concept,recalled:a.recalled}));
   await run('INSERT INTO progress(owner_id,concept,recalled) VALUES(?,?,?) ON CONFLICT(owner_id,concept) DO UPDATE SET recalled=excluded.recalled,updated_at=CURRENT_TIMESTAMP',id,a.concept,+a.recalled).run();return json({ok:true})}
 }
 if(p==='/api/orders'&&method==='GET'){
  if(rpc)return json(await rpc('orders'));
  const query='SELECT id,name,phone,email,size,faces,instructions,total,status,created_at FROM orders';
  const a=await (admin?run(query+' ORDER BY created_at DESC LIMIT 100'):run(query+' WHERE owner_id=? ORDER BY created_at DESC LIMIT 100',id)).all();return json(a.results)
 }
 if(p==='/api/orders'&&method==='POST'){
  if(!req.headers.get('content-type')?.startsWith('multipart/form-data'))return fail('Upload a multipart form.',415);
  const len=Number(req.headers.get('content-length'));if(len>6*1024*1024)return fail('Photo exceeds the upload limit.',413);
  const count=rpc?{n:await rpc("count")}:await run("SELECT count(*) AS n FROM orders WHERE owner_id=? AND created_at>datetime('now','-1 hour')",id).first();if(count.n>=10)return fail('Please wait before sending another request.',429);
  const f=await req.formData(),get=k=>typeof f.get(k)==='string'?f.get(k).trim():'',name=get('name'),n=phone(get('phone')),email=get('email'),size=get('size').split(' · ')[0],faces=Number(get('faces')),instructions=get('instructions'),photo=f.get('photo');
  if(!name||name.length>100||!n||email.length>254||(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))||!own(rates,size)||!Number.isInteger(faces)||faces<1||faces>20||instructions.length>2000)return fail('Check the name, phone, size, number of faces and instructions.');
  if(!photo||typeof photo.arrayBuffer!=='function'||photo.size>5*1024*1024||photo.size<8)return fail('Choose a JPEG or PNG under 5 MB.');
  let bytes=new Uint8Array(await photo.arrayBuffer());let type=bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'image/jpeg':[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)?'image/png':null;
  if(!type)return fail('Only JPEG or PNG images are accepted.',415);
  const oid=crypto.randomUUID(),key='references/'+oid,total=rates[size]===null?null:rates[size]*faces;
  await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:type}});
  if(rpc){
   // Do not delete the photo after an ambiguous network failure: the transaction may have committed.
   const saved=await rpc('create',{id:oid,name,phone:n,email,size,faces,instructions,total});
   if(saved?.limited){await env.BUCKET.delete(key);return fail('Please wait before sending another request.',429)}
   if(!saved?.ok)throw Error('Unconfirmed insert');
  }else try{await db.batch([run('INSERT INTO orders(id,owner_id,name,phone,email,size,faces,instructions,total,photo_key) VALUES(?,?,?,?,?,?,?,?,?,?)',oid,id,name,n,email,size,faces,instructions,total,key),run('INSERT INTO events(order_id,actor,action) VALUES(?,?,?)',oid,id,'requested')])}
  catch(e){await env.BUCKET.delete(key);throw e}
  return json({id:oid,total,status:'requested'},201)
 }
 const match=p.match(/^\/api\/orders\/([0-9a-f-]{36})(\/photo|\/events)?$/);
 if(match){
  const [,oid,sub]=match,row=rpc?await rpc('order',{id:oid}):await run('SELECT owner_id,photo_key,status FROM orders WHERE id=?',oid).first();
  if(!row||(!admin&&row.owner_id!==id))return fail('Order not found.',404);
  if(method==='GET'&&sub==='/photo'){const object=await env.BUCKET.get(row.photo_key);if(!object)return fail('Photo unavailable.',404);return new Response(object.body,{headers:{'Content-Type':object.httpMetadata?.contentType||'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'private,no-store','Content-Disposition':'inline','Content-Security-Policy':"default-src 'none'; sandbox"}})}
  if(method==='GET'&&sub==='/events'){if(rpc)return json(await rpc('events',{id:oid}));const a=await run('SELECT action,at FROM events WHERE order_id=? ORDER BY id',oid).all();return json(a.results)}
  if(method==='PATCH'&&!sub){if(!admin)return fail('Administrator permission required.',403);
   const {status}=await req.json();if(!stages.includes(status))return fail('Invalid status.');
   if(rpc){const saved=await rpc('update',{id:oid,status});if(!saved?.ok)return fail('Order not found.',404)}
   else if(row.status!==status)await db.batch([run('UPDATE orders SET status=? WHERE id=?',status,oid),run('INSERT INTO events(order_id,actor,action) VALUES(?,?,?)',oid,id,status)]);
   return json({id:oid,status})
  }
 }
 return fail('Resource or method not found.',404)
 }catch(e){console.error('Studio API error',e?.name);return fail('Could not complete the request. Please try again.',500)}
}
