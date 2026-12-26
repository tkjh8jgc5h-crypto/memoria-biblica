const COOKIE='__Host-mb_session';
const TTL=60*60*24*30;
const MAX_BYTES=800_000;
const clean=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const textBytes=s=>new TextEncoder().encode(s);
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const safeEqual=(a,b)=>{if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;};
async function hmac(secret,message){const key=await crypto.subtle.importKey('raw',textBytes(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',key,textBytes(message)));}
async function digest(s){return hex(await crypto.subtle.digest('SHA-256',textBytes(s)));}
function cookieHeader(value,maxAge){return COOKIE+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+maxAge;}
async function token(secret){const payload=Math.floor(Date.now()/1000+TTL)+'.'+crypto.randomUUID();return payload+'.'+await hmac(secret,'session:'+payload);}
async function authorized(request,secret){
 const value=(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
 if(!value)return false;
 const [exp,nonce,sig,...extra]=value.split('.');
 if(extra.length||!/^\d+$/.test(exp)||Number(exp)<Date.now()/1000||!nonce||!sig)return false;
 return safeEqual(sig,await hmac(secret,'session:'+exp+'.'+nonce));
}
async function body(request,max=MAX_BYTES){
 const declared=Number(request.headers.get('Content-Length')||0);
 if(declared>max)throw new Error('BODY');
 if(!request.body)throw new Error('BODY');
 const reader=request.body.getReader();let length=0;const chunks=[];
 while(true){let {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>max){await reader.cancel();throw new Error('BODY');}chunks.push(value);}
 const bytes=new Uint8Array(length);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 return JSON.parse(new TextDecoder().decode(bytes));
}
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const natural=v=>Number.isSafeInteger(v)&&v>=0;
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v);
function validState(s){
 if(!object(s)||!Array.isArray(s.cards)||s.cards.length>5000||!object(s.progress)||!object(s.history)||!object(s.settings))return false;
 const ids=new Set();
 for(const c of s.cards){
   if(!object(c)||!id(c.id)||ids.has(c.id)||typeof c.title!=='string'||!c.title.trim()||c.title.length>500||!Array.isArray(c.refs)||!c.refs.length||c.refs.length>30)return false;
   ids.add(c.id);for(const r of c.refs)if(!object(r)||typeof r.book!=='string'||r.book.length>100||typeof r.ch!=='string'||r.ch.length>30)return false;
 }
 for(const [k,p] of Object.entries(s.progress))if(!ids.has(k)||!object(p)||![p.attempts,p.correct,p.level,p.lapses].every(natural)||p.correct>p.attempts||p.level>6||p.lapses>p.attempts||!day(p.due))return false;
 for(const [d,h] of Object.entries(s.history))if(!day(d)||!object(h)||!natural(h.attempts)||!natural(h.correct)||h.correct>h.attempts)return false;
 return ['flash','write','reverse'].includes(s.settings.mode)&&['due','all','weak','new'].includes(s.settings.pool)&&['5','10','20','all'].includes(s.settings.limit);
}
function validAcks(acks){return object(acks)&&Object.keys(acks).length<=2000&&Object.entries(acks).every(([k,v])=>id(k)&&natural(v));}
async function setup(db){
 await db.batch([
  db.prepare('CREATE TABLE IF NOT EXISTS memoria_state (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, state TEXT NOT NULL, acks TEXT NOT NULL)'),
  db.prepare('CREATE TABLE IF NOT EXISTS memoria_login_limit (key TEXT PRIMARY KEY, bucket INTEGER NOT NULL, attempts INTEGER NOT NULL)')
 ]);
}
export async function onRequest({request,env}){
 try{
  const path=new URL(request.url).pathname.replace(/\/$/,'');
  const method=request.method;
  const secret=env.MEMORIA_PASSWORD;
  if(typeof secret!=='string'||secret.length<20||!env.DB)return clean({error:'Configura DB y MEMORIA_PASSWORD (mínimo 20 caracteres) en Cloudflare.'},503);
  // Same-origin writes only; no cross-site session mutations.
  if(method!=='GET'&&request.headers.get('Origin')!==new URL(request.url).origin)return clean({error:'Origen no autorizado.'},403);
  if(path==='/api/login'&&method==='POST'){
   const info=await body(request,3000);
   if(typeof info.password!=='string'||info.password.length>500)return clean({error:'Contraseña incorrecta.'},401);
   await setup(env.DB);
   const bucket=Math.floor(Date.now()/900000);
   const key=await hmac(secret,'login-ip:'+(request.headers.get('CF-Connecting-IP')||'unknown'));
   const limit=await env.DB.prepare('INSERT INTO memoria_login_limit (key,bucket,attempts) VALUES (?1,?2,1) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN bucket=excluded.bucket THEN attempts+1 ELSE 1 END,bucket=excluded.bucket RETURNING attempts').bind(key,bucket).first();
   if(limit.attempts>12)return clean({error:'Demasiados intentos. Espera unos minutos.'},429,{'Retry-After':'900'});
   if(!safeEqual(await digest(info.password),await digest(secret)))return clean({error:'Contraseña incorrecta.'},401);
   await env.DB.prepare('DELETE FROM memoria_login_limit WHERE key=?1 OR bucket<?2').bind(key,bucket-96).run();
   return clean({ok:true},200,{'Set-Cookie':cookieHeader(await token(secret),TTL)});
  }
  if(path==='/api/logout'&&method==='POST')return clean({ok:true},200,{'Set-Cookie':cookieHeader('',0)});
  if(!await authorized(request,secret))return clean({error:'Inicia sesión.'},401);
  if(path==='/api/state'&&method==='GET'){
   const r=await env.DB.prepare('SELECT revision,state,acks FROM memoria_state WHERE id=1').first();
   return clean(r?{revision:r.revision,state:JSON.parse(r.state),acks:JSON.parse(r.acks)}:{revision:0,state:null,acks:{}});
  }
  if(path==='/api/state'&&method==='PUT'){
   const b=await body(request);
   if(!natural(b.revision)||!validState(b.state)||!validAcks(b.acks))return clean({error:'Datos no válidos o demasiado grandes.'},400);
   const s=JSON.stringify(b.state),acks=JSON.stringify(b.acks);
   let result;
   if(b.revision===0)result=await env.DB.prepare('INSERT OR IGNORE INTO memoria_state (id,revision,state,acks) VALUES (1,1,?1,?2)').bind(s,acks).run();
   else result=await env.DB.prepare('UPDATE memoria_state SET revision=revision+1,state=?1,acks=?2 WHERE id=1 AND revision=?3').bind(s,acks,b.revision).run();
   if(result.meta.changes!==1)return clean({error:'Los datos cambiaron. Vuelve a sincronizar.'},409);
   return clean({revision:b.revision+1});
  }
  return clean({error:'Ruta no disponible.'},404);
 }catch(e){
  if(e instanceof SyntaxError||e.message==='BODY')return clean({error:'Solicitud no válida o demasiado grande.'},400);
  console.error('Memoria API error:',e?.name||'Error');return clean({error:'No se pudo acceder a la nube. Revisa la configuración de Cloudflare.'},503);
 }
}
