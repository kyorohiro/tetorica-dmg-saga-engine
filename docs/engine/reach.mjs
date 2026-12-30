import {actors,bridgeOpen,directions,enabled,execute,exitFor,start,stateIds,tileAt} from './field.mjs';

// Once inside a walkable area, all adjacent interactions are available.
// Only the bridge can change the area boundaries.
export function analyze(world,{maxStates=8192,maxSteps=100000}={}){
  const ids=stateIds(world), targets=[], locations=new Map(), areas=new Map();
  const reached=new Set(), visited=new Set(), outcomes=new Map();
  const cell=(x,y)=>y*16+x;
  for(const [map,m] of Object.entries(world.maps)){
    const lookup=new Map();
    locations.set(map,lookup);
    function add(x,y,kind,name,script){
      const t={map,x,y,kind,name,script};
      targets.push(t);
      lookup.set(cell(x,y),t);
    }
    for(const n of actors(m)) add(n.x,n.y,n.kind??'npc',n.name,n.script);
    m.rows.forEach((row,y)=>[...row].forEach((t,x)=>{
      if(t==='<'||t==='>') add(x,y,'exit',t,exitFor(m,t));
    }));
  }
  function region(s){
    const key=s.map+':'+Number(bridgeOpen(world,s));
    if(!areas.has(key)) areas.set(key,new Map());
    const cache=areas.get(key), first=cell(s.x,s.y);
    if(cache.has(first)) return cache.get(first);
    const area={id:key+':'+first,actions:new Map()};
    const queue=[[s.x,s.y]];
    cache.set(first,area);
    for(const [x,y] of queue) for(const [dx,dy] of Object.values(directions)){
      const a=x+dx,b=y+dy;
      if(a<0||a>=16||b<0||b>=10) continue;
      const pos=cell(a,b),target=locations.get(s.map).get(pos);
      if(target) area.actions.set(target,{x,y});
      else if(!cache.has(pos)&&['.',':','f','='].includes(tileAt(world,s,a,b))){
        cache.set(pos,area);
        queue.push([a,b]);
      }
    }
    return area;
  }

  const queue=[], seen=new Set();
  let steps=0,complete=true;
  function enqueue(s){
    const area=region(s);
    const mask=ids.reduce((m,id,i)=>enabled(s,id)?m|(1<<i):m,0);
    const key=area.id+':'+mask;
    if(seen.has(key)) return;
    if(seen.size>=maxStates){complete=false;return;}
    seen.add(key);
    visited.add(s.map);
    queue.push({area,map:s.map,items:s.items,flags:s.flags});
  }
  function branch(script,pc,yes){
    const key=script+':'+pc;
    outcomes.set(key,(outcomes.get(key)??0)|(yes?2:1));
  }
  enqueue(start(world));
  search: for(const {area,map,items,flags} of queue){
    for(const [target,pos] of area.actions){
      reached.add(target);
      const s={...start(world),map,...pos,items:[...items],flags:{...flags},
        event:{script:target.script,pc:0}};
      // SAY pauses input, but has no choice. Finish the event before walking.
      while(s.event){
        if(steps>=maxSteps){complete=false;break search;}
        steps++;
        execute(world,s,branch);
      }
      // Assume a win after any retries. A clear has no outgoing moves.
      if(!s.cleared) enqueue(s);
      if(!complete) break search;
    }
  }

  const issues=[];
  if(complete){
    for(const [map,m] of Object.entries(world.maps))
      if(!visited.has(map)) issues.push({kind:'map',map,name:m.name});
    for(const t of targets) if(!reached.has(t)) issues.push(t);
    for(const [script,rows] of Object.entries(world.scripts)){
      rows.forEach(([op,id,jump],pc)=>{
        if(op!=='HAS'&&op!=='IF') return;
        const mask=outcomes.get(script+':'+pc)??0;
        if(mask!==3) issues.push({kind:'branch',script,pc,op,id,jump,
          outcome:['unvisited','never','always'][mask]});
      });
    }
  }
  return {complete,states:seen.size,steps,issues};
}
