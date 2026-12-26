import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {onRequest} from '../functions/api/[[path]].js';
import '../public/sync-core.js';
const {reduce}=globalThis.MBCore;
const secret='test-only-secure-password-12345';
function createEnv(){
 const sql=new DatabaseSync(':memory:');
 const wrap=(statement,parameters=[])=>({
   bind:(...p)=>wrap(statement,p),
   first:async()=>sql.prepare(statement).get(...parameters)??null,
   run:async()=>({meta:{changes:Number(sql.prepare(statement).run(...parameters).changes)}})
 });
 return {MEMORIA_PASSWORD:secret,DB:{prepare:wrap,batch:async statements=>Promise.all(statements.map(s=>s.run()))}};
}
const fresh=()=>({cards:[{id:'b1',title:'Test',refs:[{book:'Juan',ch:'3'}]}],progress:{},history:{},settings:{mode:'flash',pool:'due',limit:'10'}});
const grade={type:'grade',id:'b1',grade:2,date:'2026-12-25'};
function request(env,path,method='GET',data,cookie,origin='https://test.example'){
 const headers={Origin:origin,...(cookie?{Cookie:cookie}:{}),...(data?{'Content-Type':'application/json'}:{})};
 return onRequest({request:new Request('https://test.example/api/'+path,{method,headers,...(data?{body:JSON.stringify(data)}:{})}),env});
}
test('authorization, D1 initialization, compare-and-swap, and replay',async()=>{
 const env=createEnv();
 assert.equal((await request(env,'state')).status,401);
 assert.equal((await request(env,'login','POST',{password:'incorrect'})).status,401);
 const login=await request(env,'login','POST',{password:secret});
 assert.equal(login.status,200);
 const header=login.headers.get('Set-Cookie');
 assert.match(header,/Secure; HttpOnly; SameSite=Strict/);
 const cookie=header.split(';')[0];
 const a=await (await request(env,'state','GET',null,cookie)).json();
 assert.deepEqual(a,{revision:0,state:null,acks:{}});
 const s=reduce(fresh(),grade);
 assert.equal((await request(env,'state','PUT',{revision:0,state:s,acks:{device1:1}},cookie,'https://other.example')).status,403);
 assert.equal((await request(env,'state','PUT',{revision:0,state:s,acks:{device1:1}},cookie)).status,200);
 assert.equal((await request(env,'state','PUT',{revision:0,state:s,acks:{device2:1}},cookie)).status,409);
 const b=await (await request(env,'state','GET',null,cookie)).json();
 assert.deepEqual(b.acks,{device1:1});
 const next=reduce(b.state,grade);
 assert.equal((await request(env,'state','PUT',{revision:b.revision,state:next,acks:{...b.acks,device2:1}},cookie)).status,200);
 const c=await (await request(env,'state','GET',null,cookie)).json();
 assert.equal(c.state.progress.b1.attempts,2);
 assert.equal(c.state.progress.b1.level,2);
 assert.equal(c.state.history['2026-12-25'].correct,2);
 assert.equal(c.acks.device2,1);
 assert.match((await request(env,'logout','POST',{},cookie)).headers.get('Set-Cookie'),/Max-Age=0/);
 assert.equal((await request(env,'state','GET',null,cookie+'tampered')).status,401);
});
test('reducers preserve other cards, settings, and history',()=>{
 let s=reduce(fresh(),grade);
 s=reduce(s,{type:'card',card:{id:'custom1',title:'Otra',refs:[{book:'Marcos',ch:'2'}]}});
 s=reduce(s,{type:'settings',patch:{limit:'20'}});
 assert.equal(s.cards.length,2);assert.equal(s.progress.b1.attempts,1);assert.equal(s.settings.limit,'20');
 s=reduce(s,{type:'card',card:{id:'b1',title:'Editada',refs:[{book:'Juan',ch:'4'}]}});
 assert.equal(s.progress.b1,undefined);assert.equal(s.history['2026-12-25'].attempts,1);
 s=reduce(s,{type:'delete',id:'custom1'});assert.equal(s.cards.length,1);
});
