import {config} from './config.js';
const storageKey='palace-auth-v1';
let session=null, refreshPending=null;
try{session=JSON.parse(sessionStorage.getItem(storageKey)||'null')}catch{}
function save(s){
 session=s?.access_token?{access_token:s.access_token,refresh_token:s.refresh_token,expires_at:Math.floor(Date.now()/1000)+(s.expires_in||3600)}:null;
 try{if(session)sessionStorage.setItem(storageKey,JSON.stringify(session));else sessionStorage.removeItem(storageKey)}catch{}
 return session;
}
async function request(path,{method='GET',body,token,raw=false,headers={}}={}){
 const r=await fetch(config.url+path,{method,headers:{apikey:config.key,...(token?{Authorization:'Bearer '+token}:{}),...(body&&!raw?{'Content-Type':'application/json'}:{}),...headers},body:body?raw?body:JSON.stringify(body):undefined,redirect:'error',cache:'no-store'});
 if(!r.ok){let a={};try{a=await r.json()}catch{}throw new Error(a.msg||a.message||a.error_description||a.error||'Request failed ('+r.status+')')}
 if(raw&&method==='GET')return r.blob();
 return r.status===204?null:r.json().catch(()=>null)
}
async function token(){
 if(!session)throw Error('Sign in first.');
 if(session.expires_at>Date.now()/1000+60)return session.access_token;
 if(!refreshPending)refreshPending=(async()=>{try{let s=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token}});save(s);return session.access_token}catch(e){save(null);throw Error('Your session expired. Sign in again.')}finally{refreshPending=null}})();
 return refreshPending
}
const callback=()=>location.origin+'/business/';
function b64url(bytes){return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
async function pkce(flow){let verifier=b64url(crypto.getRandomValues(new Uint8Array(32))),challenge=b64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));localStorage.setItem('palace-pkce',JSON.stringify({verifier,flow,expires:Date.now()+3600000}));return {code_challenge:challenge,code_challenge_method:'s256'}}
export const auth={
 hasSession:()=>!!session,
 accessToken:token,
 async login(email,password){return save(await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}}))},
 async signup(email,password){let a=await request('/auth/v1/signup?redirect_to='+encodeURIComponent(callback()),{method:'POST',body:{email,password,...await pkce('signup')}});if(a.access_token)save(a);return !!a.access_token},
 async recover(email){await request('/auth/v1/recover?redirect_to='+encodeURIComponent(callback()),{method:'POST',body:{email,...await pkce('recover')}})},
 async callback(){let u=new URL(location.href),code=u.searchParams.get('code'),hash=new URLSearchParams(u.hash.slice(1));let error=u.searchParams.get('error_description')||hash.get('error_description');if(!code&&!error&&!hash.get('access_token'))return null;
  history.replaceState(null,'',location.pathname);
  if(error)throw Error(error);
  if(!code)throw Error('For your protection, open the confirmation link in the same browser where you requested it.');
  let saved;try{saved=JSON.parse(localStorage.getItem('palace-pkce')||'null')}catch{}
  if(!saved?.verifier||saved.expires<Date.now())throw Error('Open this link in the same browser that requested it, or request a new link.');
  let a=await request('/auth/v1/token?grant_type=pkce',{method:'POST',body:{auth_code:code,code_verifier:saved.verifier}});
  localStorage.removeItem('palace-pkce');save(a);return saved.flow
 },
 async password(password){await request('/auth/v1/user',{method:'PUT',token:await token(),body:{password}})},
 async user(){return request('/auth/v1/user',{token:await token()})},
 async enroll(){return request('/auth/v1/factors',{method:'POST',token:await token(),body:{factor_type:'totp',friendly_name:'Art Palace administrator'}})},
 async removeFactor(id){return request('/auth/v1/factors/'+encodeURIComponent(id),{method:'DELETE',token:await token()})},
 async verifyFactor(id,code){let path='/auth/v1/factors/'+encodeURIComponent(id);let challenge=await request(path+'/challenge',{method:'POST',token:await token(),body:{}});let a=await request(path+'/verify',{method:'POST',token:await token(),body:{challenge_id:challenge.id,code}});save(a)},
 async logout(){try{if(session)await request('/auth/v1/logout?scope=local',{method:'POST',token:await token()})}finally{save(null)}}
};
export const catalog=()=>request('/rest/v1/rpc/palace_catalog',{method:'POST',body:{}});
export const rpc=async(op,payload={})=>request('/rest/v1/rpc/palace_business',{method:'POST',token:await token(),body:{op,payload}});
function path(bucket,key){return '/storage/v1/object/'+bucket+'/'+key.split('/').map(encodeURIComponent).join('/')}
export async function imageFile(file){if(!file||file.size<8||file.size>5242880||!['image/jpeg','image/png'].includes(file.type))throw Error('Choose a JPEG or PNG under 5 MB.');let bytes=new Uint8Array(await file.slice(0,8).arrayBuffer());if(!(bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&file.type==='image/jpeg')&&!([137,80,78,71,13,10,26,10].every((x,i)=>x===bytes[i])&&file.type==='image/png'))throw Error('That file is not a JPEG or PNG.');const decoded=await createImageBitmap(file);if(decoded.width*decoded.height>24000000){decoded.close();throw Error('Choose a picture under 24 megapixels.')}decoded.close();return file}
export const upload=async(bucket,key,file)=>request(path(bucket,key),{method:'POST',token:await token(),raw:true,body:file,headers:{'Content-Type':file.type,'x-upsert':'false'}});
export const privatePhoto=async(key)=>request('/storage/v1/object/authenticated/palace-references/'+key.split('/').map(encodeURIComponent).join('/'),{token:await token(),raw:true});
export const artworkURL=a=>a.source==='repository'?'/assets/'+encodeURIComponent(a.file_key):config.url+'/storage/v1/object/public/palace-gallery/'+a.file_key.split('/').map(encodeURIComponent).join('/');
