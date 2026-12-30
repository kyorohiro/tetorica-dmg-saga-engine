export const directions = {up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]};

// The original two-map JSON used a single npc and one common exit.
export const actorKinds=['npc','chest','door'];
export const actors=m=>m.npcs??(m.npc?[m.npc]:[]);
export const exitFor=(m,t)=>m.exits?.[t]??m.exit;
export function facingActor(m,s){
  const [dx,dy]=directions[s.facing];
  return actors(m).find(n=>n.x===s.x+dx && n.y===s.y+dy);
}
export const actorKey=(map,n)=>map+'/'+n.x+','+n.y;

export const stateIds=w=>[...Object.keys(w.state.items),...Object.keys(w.state.flags)];
export const enabled=(s,id)=>s.items.includes(id)||s.flags[id]===true;
export const bridgeOpen=(w,s)=>!w.state.bridge || enabled(s,w.state.bridge);
export const lampLit=(w,s)=>!!w.state.lamp && enabled(s,w.state.lamp);
export function objective(w,s){
  return w.hints?.find(h=>(!h.map||h.map===s.map)&&(!h.when||enabled(s,h.when)))?.text;
}

export function start(world) {
  return {...world.start, items:[], flags:{}, visits:{[world.start.map]:1},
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
      if (!s.items.includes(a)) s.items.push(a);
      result=a; break;
    case 'SET': s.flags[a]=true; result=a+' = 1'; break;
    case 'WARP':
      s.lastActor=null; s.map=a; s.x=b; s.y=c;
      s.visits[a]=(s.visits[a]??0)+1;
      result=a+' ('+b+', '+c+')'; break;
    case 'BATTLE': s.battle=battle(); result='潮ガニ'; break;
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
      s.lastActor=npc;
      s.event={script:npc.script,pc:0,actor:actorKey(s.map,npc),visit:s.visits[s.map],speaker:npc.name};
    }
    else s.hint='調べたいものの方を向いてください。';
  } else if (npc) s.hint=npc.name+(npc.kind&&npc.kind!=='npc'?'を調べる':'に話す')+'には A を押します。';
  else {
    const tile=tileAt(world,s,x,y);
    if (tile==='>' || tile==='<') s.event={script:exitFor(m,tile),pc:0};
    else if (['.',':','f','='].includes(tile)) {s.x=x; s.y=y;}
    else s.hint='ここは通れません。';
  }
}

// One input per call. A paused event advances only with Step.
function battle(){return {hp:9,enemy:12,turn:1,guard:false};}
function fight(s,key){
  const b=s.battle;
  if(!b.hp){
    if(key==='action') s.battle=battle();
    return;
  }
  if(key!=='action'){
    if(key==='up'||key==='left') b.guard=false;
    if(key==='down'||key==='right') b.guard=true;
    return;
  }
  const strong=b.turn%2===0;
  if(!b.guard||strong) b.enemy-=3;
  if(!b.enemy){delete s.battle;return;}
  if(!b.guard) b.hp=Math.max(0,b.hp-(strong?8:2));
  b.turn++;
}
export function input(world,s,key) {
  if(s.cleared) return;
  if(s.battle){
    if(key==='pause') s.paused=!s.paused;
    else if(!s.paused) fight(s,key);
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
  while (s.event && !s.battle && !s.dialogue && !s.paused) execute(world,s);
}
