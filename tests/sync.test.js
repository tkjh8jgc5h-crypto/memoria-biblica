import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {webcrypto} from 'node:crypto';
const core=fs.readFileSync(new URL('../public/sync-core.js',import.meta.url),'utf8');
const client=fs.readFileSync(new URL('../public/sync.js',import.meta.url),'utf8');
const fresh=()=>({cards:[{id:'b1',title:'Test',refs:[{book:'Juan',ch:'3'}]}],progress:{},history:{},settings:{mode:'flash',pool:'due',limit:'10'}});
const wait=async predicate=>{for(let i=0;i<150;i++){if(predicate())return;await new Promise(r=>setTimeout(r,20));}throw Error('Timeout');};
test('actual browser sync queue: two devices, offline queue, lost acknowledgement',async()=>{
 let remote={revision:0,state:null,acks:{}};
 const allTimers=[];
 function device(name){
  let offline=false,lose=false,status='',local=fresh();
  const storage={'memoria-biblica-sync-v2':JSON.stringify({device:name,seq:0,revision:0,base:null,queue:[],signedIn:true})};
  const el={syncStatus:{set textContent(v){status=v;}},syncCaption:{},syncNow:{},syncLogout:{}};
  const sandbox={crypto:webcrypto,console,AbortController,setInterval:()=>0,clearTimeout,setTimeout:(fn,delay)=>{const t=setTimeout(fn,delay);allTimers.push(t);return t;},
   localStorage:{getItem:k=>storage[k]??null,setItem:(k,v)=>{storage[k]=v;}},
   document:{getElementById:k=>el[k],querySelector:()=>({inert:false}),addEventListener:()=>{}},
   addEventListener:()=>{},
   fetch:async(url,options)=>{
     if(offline)throw Error('Offline');
     if(options.method==='GET')return Response.json(remote);
     const data=JSON.parse(options.body);
     if(data.revision!==remote.revision)return Response.json({error:'Conflict'},{status:409});
     remote={revision:remote.revision+1,state:data.state,acks:data.acks};
     if(lose){lose=false;throw Error('Lost response');}
     return Response.json({revision:remote.revision});
   }
  };
  sandbox.window=sandbox;
  vm.createContext(sandbox);vm.runInContext(core,sandbox);vm.runInContext(client,sandbox);
  sandbox.MBSync.start(fresh,next=>{local=next;});
  return {get status(){return status;},get local(){return local;},offline:v=>{offline=v;},lose:()=>{lose=true;},grade:()=>{local=sandbox.MBSync.commit({type:'grade',id:'b1',grade:2,date:'2026-12-25'},local.settings);},sync:()=>el.syncNow.onclick()};
 }
 try{
 const a=device('deviceA'),b=device('deviceB');await wait(()=>a.status==='Sincronizado'&&b.status==='Sincronizado');
 b.offline(true);b.grade();a.grade();
 await wait(()=>a.status==='Sincronizado'&&remote.revision===1);
 b.offline(false);b.lose();b.sync();
 await wait(()=>remote.revision===2);
 await wait(()=>b.status==='Cambios pendientes');
 b.sync();await wait(()=>b.status==='Sincronizado');
 a.sync();await wait(()=>a.local.progress.b1?.attempts===2);
 assert.equal(remote.state.progress.b1.attempts,2);
 assert.equal(remote.state.history['2026-12-25'].correct,2);
 assert.equal(b.local.progress.b1.attempts,2);
 assert.equal(remote.revision,2);
 }finally{allTimers.forEach(clearTimeout);}
});
