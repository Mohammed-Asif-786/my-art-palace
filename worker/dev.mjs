// Local-only development adapter. Synthetic identity and in-memory data.
import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
execFileSync(process.execPath,['worker/build.mjs']);
const {default:worker}=await import('../dist/server/index.js');
const sql=new DatabaseSync(':memory:');sql.exec(readFileSync('drizzle/0000_studio.sql','utf8'));
const DB={prepare(q){const st=sql.prepare(q);return {bind(...args){return {first:async()=>st.get(...args),all:async()=>({results:st.all(...args)}),run:async()=>st.run(...args)}}}},async batch(steps){sql.exec('BEGIN');try{for(const s of steps)await s.run();sql.exec('COMMIT')}catch(e){sql.exec('ROLLBACK');throw e}}};
const map=new Map(),BUCKET={async put(k,body,opts){map.set(k,{body,httpMetadata:opts.httpMetadata})},async get(k){return map.get(k)},async delete(k){map.delete(k)}};
http.createServer(async(req,res)=>{try{let chunks=[],size=0;for await(const c of req){size+=c.length;if(size>6*1024*1024){res.writeHead(413).end();return}chunks.push(c)}
 const headers=new Headers(req.headers);headers.set('oai-authenticated-user-id','local-demo-owner');headers.set('oai-authenticated-user-email','demo@example.test');
 const origin='http://'+headers.get('host');
 // Only this local preview runs with a synthetic identity.
 const response=await worker.fetch(new Request(origin+req.url,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)}),{DB,BUCKET});
 res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()))}catch{res.writeHead(500).end('Local preview error')}}).listen(Number(process.env.PORT||3000),'0.0.0.0');
