(function(){
'use strict';
const {clone,same,reduce}=window.MBCore;
const KEY='memoria-biblica-sync-v2';
const EMPTY=()=>({device:crypto.randomUUID(),seq:0,revision:0,base:null,queue:[],signedIn:false});
let envelope, fresh, listener=()=>{}, running=false, scheduled, retryTimer, lastSync=0, onlineAuth=false, status='Conectando…', error='', generation=0;
function read(){
  try{const v=JSON.parse(localStorage.getItem(KEY));if(v&&typeof v.device==='string'&&Number.isSafeInteger(v.seq)&&Array.isArray(v.queue))return v;}catch{}
  return EMPTY();
}
function persist(){try{localStorage.setItem(KEY,JSON.stringify(envelope));return true;}catch{error='No se pudo guardar en este dispositivo. Exporta una copia antes de cerrar.';paint();return false;}}
function current(){return envelope.queue.reduce((s,o)=>reduce(s,o),clone(envelope.base||fresh()));}
function paint(){
  const b=document.getElementById('syncStatus'),caption=document.getElementById('syncCaption');
  if(b)b.textContent=status;
  if(caption)caption.textContent=error||(lastSync?'Última sincronización: '+new Date(lastSync).toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit'}):'');
  const c=document.getElementById('syncNow');if(c)c.disabled=running;
  const logout=document.getElementById('syncLogout');if(logout)logout.hidden=!envelope?.signedIn;
}
function setStatus(s,e=''){status=s;error=e;paint();}
function emit(){listener(current());}
function schedule(delay=500){clearTimeout(scheduled);scheduled=setTimeout(()=>sync(),delay);}
function scheduleRetry(){clearTimeout(retryTimer);retryTimer=setTimeout(()=>sync(),12000);}
async function api(path,method='GET',data){
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),12000);
  try{
    const res=await fetch('/api/'+path,{method,credentials:'same-origin',cache:'no-store',signal:controller.signal,...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
    let body={};try{body=await res.json()}catch{}
    if(!res.ok){const e=new Error(body.error||'No se pudo conectar con la nube.');e.status=res.status;throw e;}return body;
  }finally{clearTimeout(timeout);}
}
function loginView(message=''){
  if(document.getElementById('loginOverlay')){const e=document.getElementById('loginError');if(message)e.textContent=message;return;}
  const div=document.createElement('div');div.id='loginOverlay';div.className='sync-overlay';
  div.innerHTML='<section class="sync-login" role="dialog" aria-modal="true" aria-labelledby="sync-title"><img src="trigales-logo.webp" alt="Iglesia Trigales"><h1 id="sync-title">Memoria Bíblica</h1><p>Inicia sesión para continuar tu aprendizaje en todos tus dispositivos.</p><form id="syncLoginForm"><label class="label" for="syncPassword">Contraseña personal</label><input type="password" id="syncPassword" autocomplete="current-password" required minlength="20" placeholder="Tu contraseña"><p id="loginError" class="error" role="alert"></p><button class="btn" type="submit">Iniciar sesión</button></form></section>';
  document.body.append(div);document.querySelector('.shell').inert=true;const form=div.querySelector('form'),msg=div.querySelector('#loginError'),btn=div.querySelector('button'),pw=div.querySelector('input');
  msg.textContent=message;
  form.onsubmit=async e=>{e.preventDefault();btn.disabled=true;msg.textContent='Conectando…';try{
    await api('login','POST',{password:pw.value});pw.value='';onlineAuth=true;
    envelope.signedIn=true;persist();await sync();
    if(onlineAuth){closeLogin();}else msg.textContent=error||'No fue posible iniciar sesión.';
  }catch(e){msg.textContent=e.status===401?'Contraseña incorrecta.':e.message||'No se pudo conectar.';}finally{btn.disabled=false;}};
}
function closeLogin(){document.getElementById('loginOverlay')?.remove();document.querySelector('.shell').inert=false;}
function failed(e){
  if(e.status===401){onlineAuth=false;setStatus('Sesión vencida','Inicia sesión para continuar sincronizando.');loginView('Inicia sesión para conectar tus datos.');return;}
  setStatus(envelope.queue.length?'Cambios pendientes':'Sin conexión',e.status===503?'La nube aún no está configurada.':e.message||'Conéctate a Internet para sincronizar.');scheduleRetry();
  if(!envelope.signedIn)loginView(e.status===503?'Falta configurar la base de datos o contraseña en Cloudflare.':'No se pudo conectar. Intenta nuevamente.');
}
async function sync(){
 if(running)return;
 const gen=generation;running=true;paint();
 try{
   for(let i=0;i<5;i++){
     const remote=await api('state');if(gen!==generation)return;
     onlineAuth=true;envelope.signedIn=true;
     const acks=remote.acks||{};
     // A response lost in transit does not replay operations already accepted.
     envelope.queue=envelope.queue.filter(o=>o.seq>(acks[envelope.device]||0));
     envelope.base=remote.state||fresh();envelope.revision=remote.revision;
     persist();emit();
     if(!envelope.queue.length){lastSync=Date.now();setStatus('Sincronizado');closeLogin();return;}
     const sent=envelope.queue.slice();
     const payload={revision:remote.revision,state:sent.reduce((s,o)=>reduce(s,o),envelope.base),acks:{...acks,[envelope.device]:sent[sent.length-1].seq}};
     setStatus('Sincronizando…');
     try{
       await api('state','PUT',payload);if(gen!==generation)return;
       envelope.base=payload.state;envelope.revision=remote.revision+1;
       envelope.queue=envelope.queue.filter(o=>o.seq>payload.acks[envelope.device]);persist();emit();
       lastSync=Date.now();if(!envelope.queue.length){setStatus('Sincronizado');closeLogin();return;}
     }catch(e){if(e.status!==409)throw e;}
   }
   setStatus('Cambios pendientes','Hay otros cambios en la nube; se reintentará automáticamente.');scheduleRetry();
 }catch(e){if(gen===generation)failed(e);}finally{running=false;paint();if(gen===generation&&onlineAuth&&envelope.queue.length&&status==='Sincronizado')schedule();}
}
function start(factory,onChange){
 fresh=factory;listener=onChange;envelope=read();
 document.getElementById('syncNow').onclick=()=>{if(envelope.signedIn)sync();else loginView();};
 document.getElementById('syncLogout').onclick=async()=>{
    if(running)return;
    if(envelope.queue.length){await sync();if(envelope.queue.length){alert('Hay cambios sin sincronizar. Conéctate a Internet antes de cerrar sesión.');return;}}
    if(!confirm('¿Cerrar sesión en este dispositivo? Los datos de la nube se conservarán.'))return;
    try{await api('logout','POST',{});}catch(e){alert('No fue posible cerrar sesión. Inténtalo con conexión a Internet.');return;}
    generation++;envelope=EMPTY();persist();onlineAuth=false;lastSync=0;setStatus('Sin sesión');emit();loginView();
 };
 window.addEventListener('online',()=>sync());
 window.addEventListener('focus',()=>sync());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
 setInterval(()=>{if(!document.hidden&&envelope.signedIn)sync();},30000);
 // The device may continue offline after its first successful sign-in.
 if(!envelope.signedIn)loginView();
 paint();sync();return current();
}
function commit(op,settings){
 if(!op){const old=current().settings;const patch={};for(const k of Object.keys(settings))if(settings[k]!==old[k])patch[k]=settings[k];if(!Object.keys(patch).length)return current();op={type:'settings',patch};}
 envelope.queue.push({...clone(op),seq:++envelope.seq});persist();setStatus('Cambios pendientes');schedule();return current();
}
window.MBSync={start,commit};
})();
