import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../worker/api.mjs';
test('Supabase path uses server credentials and trusted identity only',async t=>{
 const env={BUCKET:{},DATABASE_PROVIDER:'supabase',SUPABASE_URL:'https://demo.supabase.co',SUPABASE_SECRET_KEY:'sb_secret_test'};
 const request=()=>new Request('https://studio.example/api/orders',{headers:{'oai-authenticated-user-id':'alice'}});
 const calls=[];
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  assert.equal(url,'https://demo.supabase.co/rest/v1/rpc/palace_operation');
  assert.equal(opts.headers.apikey,env.SUPABASE_SECRET_KEY);
  const data=JSON.parse(opts.body);
  assert.equal(data.actor_id,'alice');
  calls.push(data.op);
  return Response.json(data.op==='account'?{role:'customer'}:[]);
 });
 assert.deepEqual(await (await api(request(),env)).json(),[]);
 assert.deepEqual(calls,['account','orders']);
 assert.equal((await api(request(),{...env,SUPABASE_SECRET_KEY:'',DB:{}})).status,503);
 assert.equal((await api(new Request('https://studio.example/api/orders'),env)).status,401);
});
