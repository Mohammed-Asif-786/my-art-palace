const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const form=$('#orderForm'),statusMessage=$('.form-status'),submitButton=$('.submit-button');
const menu=$('.menu-toggle'),nav=$('.site-nav');
function closeMenu(){nav.classList.remove('open');menu.setAttribute('aria-expanded','false')}
menu.addEventListener('click',()=>menu.setAttribute('aria-expanded',String(nav.classList.toggle('open'))));
$$('.site-nav a').forEach(a=>a.addEventListener('click',closeMenu));
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu()});
const arts=$$('.hero-art'),dots=$$('.showcase-dots button');
function showArt(i){arts.forEach((a,n)=>{a.classList.toggle('active',n===i);a.setAttribute('aria-hidden',String(n!==i))});dots.forEach((d,n)=>{d.classList.toggle('active',n===i);d.setAttribute('aria-pressed',String(n===i))})}
dots.forEach((d,i)=>d.addEventListener('click',()=>showArt(i)));showArt(0);
let category='all';
function filter(){const q=$('#artSearch').value.trim().toLowerCase();let n=0;$$('.gallery-item').forEach(a=>{const show=(category==='all'||a.dataset.type===category)&&a.textContent.toLowerCase().includes(q);a.hidden=!show;n+=+show});$('#galleryCount').textContent=n+' artwork'+(n===1?'':'s')+' shown'}
$$('.filter').forEach(b=>b.addEventListener('click',()=>{category=b.dataset.filter;$$('.filter').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b))});filter()}));$('#artSearch').addEventListener('input',filter);filter();
const dialog=$('#lightbox'),image=dialog.querySelector('img');let opener,zoom=1;
$$('.gallery-item').forEach(b=>b.addEventListener('click',()=>{opener=b;image.src=b.dataset.full;image.alt=b.querySelector('img').alt;zoom=1;image.style.transform='scale(1)';dialog.showModal()}));
dialog.querySelector('button').addEventListener('click',()=>dialog.close());dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});dialog.addEventListener('close',()=>opener?.focus());
dialog.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(1,Math.min(3,zoom+(e.deltaY<0?.15:-.15)));image.style.transform='scale('+zoom+')'},{passive:false});image.addEventListener('dblclick',()=>{zoom=1;image.style.transform='scale(1)'});
const rates={A6:250,A5:350,A4:500,A3:1000,A2:1500};const money=n=>'₹'+n.toLocaleString('en-IN');function estimate(){let rate=rates[$('#size').value.split(' · ')[0]],faces=Number($('#faces').value);$('#estimate').textContent=rate&&Number.isInteger(faces)&&faces>=1&&faces<=20?money(rate*faces)+' estimate · '+money(rate*faces*.4)+' advance after confirmation':'Custom quote / choose size and valid face count'}
$('#size').addEventListener('change',estimate);$('#faces').addEventListener('input',estimate);$$('.price-card a').forEach((a,i)=>a.addEventListener('click',()=>{$('#size').selectedIndex=i+1;estimate()}));
$('#orderOption').addEventListener('change',()=>{let n={'Single Face':1,'Double Faces':2,'Triple Faces':3}[$('#orderOption').value];if(n){$('#faces').value=n;estimate()}});
const photo=$('#photoInput'),preview=$('#photoPreview');let objectUrl='';
function clearPhoto(){if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl='';preview.removeAttribute('src');preview.hidden=true}
function status(text,type=''){statusMessage.textContent=text;statusMessage.className='form-status '+type}
photo.addEventListener('change',()=>{clearPhoto();const f=photo.files[0];if(!f)return;if(!['image/jpeg','image/png'].includes(f.type)||f.size>5*1024*1024){photo.value='';status('Choose a JPEG or PNG under 5 MB.','error');return}objectUrl=URL.createObjectURL(f);preview.src=objectUrl;preview.hidden=false;status('')});
form.addEventListener('submit',async e=>{e.preventDefault();if(!form.reportValidity())return;let n=$('#phone').value.replace(/\D/g,'');if(n.length===12&&n.startsWith('91'))n=n.slice(2);if(!/^[6-9]\d{9}$/.test(n)){status('Enter a valid Indian mobile number.','error');$('#phone').focus();return}submitButton.disabled=true;status('Saving securely…');
try{const payload=new FormData(form);payload.set('phone',n);const res=await fetch('/api/orders',{method:'POST',body:payload});let result=await res.json().catch(()=>({error:'The studio backend is unavailable on this host.'}));if(!res.ok||!result.id)throw Error(result.error||'Request was not confirmed.');
form.reset();clearPhoto();estimate();status('Practice request saved. Reference: '+result.id+' · View it in My studio.','success')}catch(e){status(e.message,'error')}finally{submitButton.disabled=false}});
