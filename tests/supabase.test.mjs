import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../worker/api.mjs';
test('Supabase path uses server credentials and trusted identity only',async t=>{
 const env={BUCKET:{},DATABASE_PROVIDER:'supabase',SUPABASE_URL:'https://demo.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',PALACE_WORKER_TOKEN:'test-only'};
 const request=()=>new Request('https://studio.example/api/orders',{headers:{'oai-authenticated-user-id':'alice'}});
 const calls=[];
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  assert.equal(url,'https://demo.supabase.co/rest/v1/rpc/palace_worker');
  assert.equal(opts.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY);
  assert.equal(opts.headers['x-palace-worker'],env.PALACE_WORKER_TOKEN);
  const data=JSON.parse(opts.body);
  assert.equal(data.actor_id,'alice');
  calls.push(data.op);
  return Response.json(data.op==='account'?{role:'customer'}:[]);
 });
 assert.deepEqual(await (await api(request(),env)).json(),[]);
 assert.deepEqual(calls,['account','orders']);
 assert.equal((await api(request(),{...env,PALACE_WORKER_TOKEN:'',DB:{}})).status,503);
 assert.equal((await api(new Request('https://studio.example/api/orders'),env)).status,401);
});

test('owner link requires trusted Site admin, same origin and verified matching Supabase identity',async t=>{
 const env={BUCKET:{},DATABASE_PROVIDER:'supabase',SUPABASE_URL:'https://demo.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test',PALACE_WORKER_TOKEN:'test-only'};
 const req=(overrides={})=>new Request('https://studio.example/api/business/link',{method:'POST',headers:{origin:'https://studio.example','oai-authenticated-user-id':'owner','oai-authenticated-user-email':'owner@example.com',authorization:'Bearer valid-token',...overrides},body:JSON.stringify({role:'admin',auth_id:'forged'})});
 let role='customer',email='owner@example.com',verified=true,links=0;
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  if(String(url).endsWith('/auth/v1/user')){
   assert.equal(opts.headers.Authorization,'Bearer valid-token');
   return Response.json({id:'verified-id',email,email_confirmed_at:verified?'2026-12-30':null});
  }
  const data=JSON.parse(opts.body);
  assert.equal(data.actor_id,'owner');
  if(data.op==='account')return Response.json({role});
  assert.equal(data.op,'link_business');assert.deepEqual(data.payload,{auth_id:'verified-id',site_email:'owner@example.com'});links++;return Response.json({ok:true});
 });
 assert.equal((await api(req(),env)).status,403);
 role='admin';
 assert.equal((await api(req({origin:'https://evil.example'}),env)).status,403);
 email='other@example.com';assert.equal((await api(req(),env)).status,403);
 email='owner@example.com';verified=false;assert.equal((await api(req(),env)).status,403);
 verified=true;assert.equal((await api(req(),env)).status,200);assert.equal(links,1);
});
