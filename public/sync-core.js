/* Reducer shared by the local queue and synchronization. */
(function(root){
'use strict';
const clone = value => JSON.parse(JSON.stringify(value));
const same = (a,b)=>JSON.stringify(a)===JSON.stringify(b);
const shift = (key,days)=>{const d=new Date(key+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)};
function reduce(previous,op){
  const s=clone(previous);
  switch(op.type){
    case 'settings': Object.assign(s.settings,op.patch); break;
    case 'grade': {
      if(!s.cards.some(c=>c.id===op.id))break;
      const p={...(s.progress[op.id]||{attempts:0,correct:0,level:0,lapses:0,due:op.date})};
      p.attempts++;
      if(op.grade===2){p.correct++;p.level=Math.min(6,p.level+1);p.due=shift(op.date,[0,1,3,7,14,30,60][p.level]);}
      else if(op.grade===1){p.level=Math.min(2,Math.max(1,p.level));p.due=shift(op.date,1);}
      else {p.level=Math.max(0,p.level-1);p.lapses++;p.due=op.date;}
      s.progress[op.id]=p;
      const h=s.history[op.date]||{attempts:0,correct:0};h.attempts++;if(op.grade===2)h.correct++;s.history[op.date]=h;break;
    }
    case 'card': {
      const index=s.cards.findIndex(c=>c.id===op.card.id);
      if(index<0)s.cards.push(op.card);
      else {if(!same(s.cards[index].refs,op.card.refs))delete s.progress[op.card.id];s.cards[index]=op.card;}
      break;
    }
    case 'delete':s.cards=s.cards.filter(c=>c.id!==op.id);delete s.progress[op.id];break;
    case 'replace':return clone(op.state);
    default:throw Error('Operación no válida');
  }
  return s;
}
root.MBCore={clone,same,reduce};
})(typeof globalThis!=='undefined'?globalThis:window);
