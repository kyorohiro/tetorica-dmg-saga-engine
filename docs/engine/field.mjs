export const directions = {up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]};

export function start(world) {
  return {...world.start, items:[], flags:{}, visits:{[world.start.map]:1},
    event:null, dialogue:null, trace:[], paused:false, hint:''};
}

export function tileAt(world,s,x,y) {
  const tile=world.maps[s.map].rows[y]?.[x];
  return tile==='=' && !s.items.includes('pass') ? '~' : tile;
}

function execute(world,s) {
  const {script,pc}=s.event;
  const [op,a,b,c]=world.scripts[script][pc];
  let next=pc+1, result='';
  switch(op) {
    case 'HAS':
    case 'IF': {
      const yes=op==='HAS' ? s.items.includes(a) : !!s.flags[a];
      if (yes) next=b;
      result=a+' '+Number(yes)+' → '+next;
      break;
    }
    case 'SAY': s.dialogue=a; result=a; break;
    case 'GIVE':
      if (!s.items.includes(a)) s.items.push(a);
      result=a; break;
    case 'SET': s.flags[a]=true; result=a+' = 1'; break;
    case 'WARP':
      s.map=a; s.x=b; s.y=c;
      s.visits[a]=(s.visits[a]??0)+1;
      result=a+' ('+b+', '+c+')'; break;
    case 'END': next=null; break;
    default: throw Error('Unknown instruction '+op);
  }
  s.trace.unshift({script,pc,op,result});
  s.trace.length=Math.min(10,s.trace.length);
  s.event=next===null ? null : {script,pc:next};
}

function interact(world,s,key) {
  const {npc,exit}=world.maps[s.map];
  const talk=key==='action';
  if (!talk) s.facing=key;
  const [dx,dy]=directions[s.facing];
  const x=s.x+dx,y=s.y+dy;
  const person=x===npc.x && y===npc.y;
  s.hint='';
  if (talk) {
    if (person) s.event={script:npc.script,pc:0};
    else s.hint='話したい人の方を向いてください。';
  } else if (person) s.hint=npc.name+'に話すには A を押します。';
  else {
    const tile=tileAt(world,s,x,y);
    if (tile==='>' || tile==='<') s.event={script:exit,pc:0};
    else if (['.',':','f','='].includes(tile)) {s.x=x; s.y=y;}
    else s.hint='ここは通れません。';
  }
}

// One input per call. A paused event advances only with Step.
export function input(world,s,key) {
  if (key==='pause') s.paused=!s.paused;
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
  while (s.event && !s.dialogue && !s.paused) execute(world,s);
}
