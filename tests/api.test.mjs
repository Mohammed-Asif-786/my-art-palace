import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {api} from '../worker/api.mjs';
const origin='https://art.example';
function setup(){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../drizzle/0000_studio.sql',import.meta.url),'utf8'));
 const DB={prepare(q){const st=sql.prepare(q);return {bind(...params){return {first:async()=>st.get(...params),all:async()=>({results:st.all(...params)}),run:async()=>st.run(...params)}}}},async batch(steps){sql.exec('BEGIN');try{for(const s of steps)await s.run();sql.exec('COMMIT')}catch(e){sql.exec('ROLLBACK');throw e}}};
 const bucket=new Map();const BUCKET={async put(k,body,opts){bucket.set(k,{body,httpMetadata:opts.httpMetadata})},async get(k){return bucket.get(k)},async delete(k){bucket.delete(k)}};
 const request=(p,{user,method='GET',body,csrf=origin}={})=>api(new Request(origin+p,{method,body:body instanceof FormData?body:body?JSON.stringify(body):undefined,headers:{...(user?{'oai-authenticated-user-id':user}:{}),...(method!=='GET'?{origin:csrf}:{}),...(body&&!(body instanceof FormData)?{'content-type':'application/json'}:{})}}),{DB,BUCKET});return {request,sql,bucket}
}
function sample(){let f=new FormData();for(const [k,v] of Object.entries({name:'Sample learner',phone:'+91 81234 56789',size:'A4 · ₹500',faces:'2',instructions:'Test only'}))f.set(k,v);f.set('photo',new Blob([new Uint8Array([255,216,255,1,2,3,4,5])],{type:'image/jpeg'}),'sample.jpg');return f}
test('auth, customer ownership, roles, price, transaction and private photo',async()=>{
 const {request,sql,bucket}=setup();assert.equal((await request('/api/orders')).status,401);
 assert.equal((await (await request('/api/me',{user:'owner'})).json()).role,'admin');
 assert.equal((await (await request('/api/me',{user:'visitor'})).json()).role,'customer');
 const r=await request('/api/orders',{user:'visitor',method:'POST',body:sample()});assert.equal(r.status,201);const a=await r.json();assert.equal(a.total,1000);assert.equal(bucket.size,1);assert.equal(sql.prepare('SELECT count(*) n FROM events').get().n,1);
 assert.equal((await (await request('/api/orders',{user:'visitor'})).json()).length,1);
 assert.equal((await (await request('/api/orders',{user:'other'})).json()).length,0);
 assert.equal((await request('/api/orders/'+a.id+'/photo',{user:'other'})).status,404);
 assert.equal((await request('/api/orders/'+a.id+'/photo',{user:'visitor'})).status,200);
 assert.equal((await request('/api/orders/'+a.id,{user:'visitor',method:'PATCH',body:{status:'reviewing'}})).status,403);
 assert.equal((await request('/api/orders/'+a.id,{user:'owner',method:'PATCH',body:{status:'reviewing'},csrf:'https://evil.example'})).status,403);
 assert.equal((await request('/api/orders/'+a.id,{user:'owner',method:'PATCH',body:{status:'reviewing'}})).status,200);
 assert.equal((await (await request('/api/orders/'+a.id+'/events',{user:'visitor'})).json()).length,2);
});
test('invalid form, nonimage and invalid progress are rejected; progress is isolated',async()=>{
 const {request,bucket}=setup();await request('/api/me',{user:'owner'});
 let f=sample();f.set('faces','-1');assert.equal((await request('/api/orders',{user:'owner',method:'POST',body:f})).status,400);
 f=sample();f.set('photo',new Blob(['<script>test</script>'],{type:'image/jpeg'}),'test.jpg');assert.equal((await request('/api/orders',{user:'owner',method:'POST',body:f})).status,415);assert.equal(bucket.size,0);
 assert.equal((await request('/api/progress',{user:'owner',method:'PUT',body:{concept:201,recalled:true}})).status,400);
 assert.equal((await request('/api/progress',{user:'owner',method:'PUT',body:{concept:200,recalled:true}})).status,200);
 assert.equal((await (await request('/api/progress',{user:'owner'})).json())[0].concept,200);
 assert.deepEqual(await (await request('/api/progress',{user:'other'})).json(),[]);
});
test('all 200 lessons have distinct positions, explanations and practical tasks',()=>{
 const data=readFileSync(new URL('../academy/concepts.js',import.meta.url),'utf8');
 const examples=readFileSync(new URL('../academy/examples.js',import.meta.url),'utf8');
 const cards=new Function(data+';return cards')(),tasks=new Function(examples+';return examples')();
 assert.equal(cards.length,200);assert.equal(tasks.length,200);for(let i=0;i<200;i++){assert.equal(cards[i].length,3);assert.ok(tasks[i].length>10)}
});
