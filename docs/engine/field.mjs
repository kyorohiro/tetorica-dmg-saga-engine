import {battle,fight,weapons,give} from './combat.mjs';
export const fieldKeys=w=>['up','down','left','right','action','pause','step','herb','skill','target','removeArmor','unequip',
  ...Object.keys(w.state.items).map(id=>'equip:'+id)];
export const directions = {up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]};

// The original two-map JSON used a single npc and one common exit.
export const actorKinds=['npc','chest','door'];
export const actors=m=>m.npcs??(m.npc?[m.npc]:[]);
export const exitTiles=['<','>','^','v'];
export const exitFor=(m,t)=>m.exits?.[t]??m.exit;
export const opposite={up:'down',down:'up',left:'right',right:'left'};
export function position(n,s,i){
  const [dx,dy]=n.walk && (s.away & (1<<i)) ? directions[n.walk] : [0,0];
  return {x:n.x+dx,y:n.y+dy};
}
export function advanceTown(m,s){
  s.moved=0;
  if(!hasWalkers(m)) return;
  s.phase^=1;
  if(s.phase) return;
  actors(m).forEach((n,i)=>{
    if(!n.walk) return;
    const bit=1<<i;
    const {x,y}=position(n,{away:s.away^bit},i);
    if(x===s.x&&y===s.y) return;
    s.look[i]=s.away&bit?opposite[n.walk]:n.walk;
    s.away^=bit;
    s.moved|=bit;
  });
}
export const hasWalkers=m=>actors(m).some(n=>n.walk);
export function facingActor(m,s){
  const [dx,dy]=directions[s.facing];
  return actors(m).find((n,i)=>{
    const {x,y}=position(n,s,i);
    return x===s.x+dx && y===s.y+dy;
  });
}
export const actorKey=(map,n)=>map+'/'+n.x+','+n.y;

export const stateIds=w=>[...Object.keys(w.state.items),...Object.keys(w.state.flags)];
export const enabled=(s,id)=>s.items.includes(id)||s.flags[id]===true;
export const bridgeOpen=(w,s)=>!w.state.bridge || enabled(s,w.state.bridge);
export const lampLit=(w,s)=>!!w.state.lamp && enabled(s,w.state.lamp);
export function hintText(hints,s){
  return hints?.find(h=>(!h.map||h.map===s.map)&&(!h.when||enabled(s,h.when)))?.text;
}
export function objective(w,s){
  return hintText(w.hints,s);
}

export function start(world) {
  return {...world.start, away:0,phase:0,moved:0,look:[],equipped:null,armor:null,gold:0,xp:0,allyXp:0,rng:42,wounds:0,service:0,price:0,choice:0,receipt:0,medicine:world.combat?.medicine?.count??0, items:[], flags:{}, visits:{[world.start.map]:1},
    event:null, dialogue:null, trace:[], comparisons:{}, paused:false, hint:''};
}

export function tileAt(world,s,x,y) {
  const tile=world.maps[s.map].rows[y]?.[x];
  return tile==='=' && !bridgeOpen(world,s) ? '~' : tile;
}

// Keep the first conversation of each entry separate from the rolling log.
function recordBranch(s,branch) {
  const {actor,visit}=s.event;
  if(!actor) return;
  const history=s.comparisons[actor]??={first:{visit,branches:[]}};
  if (history.first.visit!==visit && history.latest?.visit!==visit)
    history.latest={visit,branches:[]};
  const current=history.latest??history.first;
  if (!current.complete) current.branches.push(branch);
}

export function firstDifference(history) {
  if (!history?.latest) return null;
  for (const before of history.first.branches) {
    const after=history.latest.branches.find(row=>row.pc===before.pc);
    if (after && before.next!==after.next) return {before,after};
  }
  return null;
}

// Services 1 and 2 are inn and herb shop. Higher IDs encode the item slot.
export const saleItem=(w,s)=>s.service>=3?Object.keys(w.state.items)[s.service-3]:null;
// A BUY and any following GOODS rows share a single confirmation.
export function stock(w,s){
  const {script,pc,next}=s.trace[0];
  return w.scripts[script].slice(pc,next);
}
export function execute(world,s,onBranch) {
  const {script,pc}=s.event;
  const [op,a,b,c]=world.scripts[script][pc];
  let next=pc+1, result='';
  switch(op) {
    case 'HAS':
    case 'IF': {
      const yes=op==='HAS' ? s.items.includes(a) : !!s.flags[a];
      onBranch?.(script,pc,yes);
      if (yes) next=b;
      recordBranch(s,{pc,op,key:a,value:Number(yes),next});
      result=a+' '+Number(yes)+' → '+next;
      break;
    }
    case 'SAY': s.dialogue=a; result=a; break;
    case 'GIVE':
      if(s.event.actor && s.lastActor?.kind==='chest' && !s.items.includes(a)) s.chestLoot=a;
      give(world,s,a);
      result=a; break;
    case 'SET': s.flags[a]=true; result=a+' = 1'; break;
    case 'WARP':
      s.phase=s.away=s.moved=0; s.look=[];
      s.lastActor=null; s.map=a; s.x=b; s.y=c;
      s.visits[a]=(s.visits[a]??0)+1;
      result=a+' ('+b+', '+c+')'; break;
    case 'BUY':
      while(world.scripts[script][next][0]==='GOODS') next++;
      s.service=3+Object.keys(world.state.items).indexOf(a);
      s.price=b;
      result=a+' · '+b+' G';
      break;
    case 'INN': case 'SHOP':
      s.service=op==='INN'?1:2;
      s.price=a;
      result=a+' G';
      break;
    case 'BATTLE': s.battle=battle(world,s,a); result=s.battle.foe.name; break;
    case 'CLEAR': s.cleared=true; next=null; result='クリア'; break;
    case 'END': {
      const history=s.comparisons[s.event.actor];
      if (history) (history.latest??history.first).complete=true;
      next=null;
      break;
    }
    default: throw Error('Unknown instruction '+op);
  }
  s.trace.unshift({script,pc,op,result,next});
  s.trace.length=Math.min(10,s.trace.length);
  s.event=next===null ? null : {...s.event,pc:next};
}

function interact(world,s,key) {
  const m=world.maps[s.map];
  const talk=key==='action';
  if (!talk) s.facing=key;
  const [dx,dy]=directions[s.facing];
  const x=s.x+dx,y=s.y+dy;
  const npc=facingActor(m,s);
  s.hint='';
  if (talk) {
    if (npc) {
      if((npc.kind??'npc')==='npc') s.look[actors(m).indexOf(npc)]=opposite[s.facing];
      s.lastActor=npc;
      s.event={script:npc.script,pc:0,actor:actorKey(s.map,npc),visit:s.visits[s.map],speaker:npc.name};
    }
    else s.hint='調べたいものの方を向いてください。';
  } else if (npc) s.hint=npc.name+(npc.kind&&npc.kind!=='npc'?'を調べる':'に話す')+'には A を押します。';
  else {
    const tile=tileAt(world,s,x,y);
    if (exitTiles.includes(tile)) s.event={script:exitFor(m,tile),pc:0};
    else if (['.',':','f','='].includes(tile)) {
      s.x=x; s.y=y; advanceTown(m,s);
      // Advance only for a successful step onto a flower in an encounter area.
      if(tile==='f'&&m.encounter){
        s.rng=(25173*s.rng+13849)&65535;
        if(s.rng*100<m.encounter.chance*65536) s.battle=battle(world,s,m.encounter.enemy,m.encounter.partner);
      }
    }
    else s.hint='ここは通れません。';
  }
}

// One input per call. A paused event advances only with Step.
export function input(world,s,key,observeTurn) {
  if(!s.paused&&(key==='action'||Object.hasOwn(directions,key))) {delete s.victory; delete s.loot;}
  if((!s.paused&&(key==='action'||(!s.dialogue&&Object.hasOwn(directions,key))))||
     (s.paused&&key==='step'&&s.dialogue)) delete s.chestLoot;
  s.moved=0;
  if(s.cleared) return;
  if(key==='removeArmor'||key==='unequip'||key.startsWith('equip:')){
    if(!s.paused&&!s.event&&!s.battle){
      const id=key.slice(6);
      if(key==='removeArmor') s.armor=null;
      else if(key==='unequip') s.equipped=null;
      else if(s.items.includes(id)&&world.combat?.armor?.some(v=>v.item===id)) s.armor=id;
      else if(s.items.includes(id)&&weapons(world).some(v=>v.item===id)) s.equipped=id;
    }
    return;
  }
  if(key==='herb'){
    if(!s.paused&&!s.event&&!s.battle&&s.medicine&&s.wounds&&world.combat?.medicine){
      s.wounds=Math.max(0,s.wounds-world.combat.medicine.heal);
      s.medicine--;
    }
    return;
  }
  if(s.service){
    if(key==='pause') s.paused=!s.paused;
    if(s.paused) return;
    if(!s.receipt&&s.service>=3&&(key==='up'||key==='down')){
      const rows=stock(world,s);
      if(rows.length===1) return;
      const index=rows.findIndex(row=>row[1]===saleItem(world,s));
      const [,id,price]=rows[(index+rows.length+(key==='up'?-1:1))%rows.length];
      s.service=3+Object.keys(world.state.items).indexOf(id);
      s.price=price;
      s.choice=0;
      return;
    }
    if(!s.receipt&&(key==='left'||key==='right')) s.choice=Number(key==='left');
    if(key!=='action') return;
    if(!s.receipt&&s.choice){
      const inn=s.service===1,item=saleItem(world,s);
      if(item?s.items.includes(item):inn?!s.wounds:s.medicine>=255) s.receipt=3;
      else if(s.gold<s.price) s.receipt=2;
      else {
        s.gold-=s.price;
        if(inn){s.restoredHp=s.wounds; s.wounds=0;}
        else if(item) give(world,s,item);
        else s.medicine++;
        s.receipt=1;
      }
      return;
    }
    delete s.restoredHp;
    s.service=s.price=s.choice=s.receipt=0;
  } else if(s.battle){
    if(key==='pause') s.paused=!s.paused;
    else if(!s.paused) fight(world,s,key,observeTurn);
    if(s.battle) return;
  } else if (key==='pause') s.paused=!s.paused;
  else if (key==='step') {
    if (!s.paused || !s.event) return;
    s.dialogue=null;
    execute(world,s);
    return;
  } else if (s.dialogue) {
    if (key!=='action' || s.paused) return;
    s.dialogue=null;
  } else if (!s.event && (key==='action' || Object.hasOwn(directions,key))) {
    interact(world,s,key);
  }
  while (s.event && !s.service && !s.battle && !s.dialogue && !s.paused) execute(world,s);
}
