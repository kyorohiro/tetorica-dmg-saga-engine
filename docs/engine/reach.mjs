import {stock,advanceTown,hasWalkers,position,actors,bridgeOpen,directions,enabled,execute,exitTiles,exitFor,start,stateIds,tileAt} from './field.mjs';

// Once inside a walkable area, all adjacent interactions are available.
// Only the bridge can change the area boundaries.
export function analyze(world,{maxStates=32768,maxSteps=100000}={}){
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
      if(exitTiles.includes(t)) add(x,y,'exit',t,exitFor(m,t));
    }));
  }
  function region(s){
    // On moving maps, even backtracking can open a passage.
    const m=world.maps[s.map];
    const drop=world.combat?.enemies[m.encounter?.enemy]?.drop;
    // A flower step can change which routes are open, even without walkers.
    if(hasWalkers(m)||(drop&&conditions.has(drop)&&!s.items.includes(drop))){
      const area={id:[s.map,s.x,s.y,s.phase,s.away].join(':'),actions:new Map(),moves:[]};
      const lookup=locations.get(s.map);
      for(const [dx,dy] of Object.values(directions)){
        const x=s.x+dx,y=s.y+dy;
        const n=actors(m).find((a,i)=>{
          const p=position(a,s,i);
          return p.x===x&&p.y===y;
        });
        const t=tileAt(world,s,x,y);
        if(n||exitTiles.includes(t)) area.actions.set(lookup.get(n?cell(n.x,n.y):cell(x,y)),{x:s.x,y:s.y});
        else if(['.',':','f','='].includes(t)) area.moves.push({x,y});
      }
      return area;
    }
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

  // Only purchases that can affect a path need an extra search branch.
  const conditions=new Set([world.state.bridge]);
  for(const rows of Object.values(world.scripts))
    for(const [op,id] of rows) if(op==='HAS'||op==='IF') conditions.add(id);
  const relevant=ids.filter(id=>conditions.has(id));
  const queue=[], seen=new Set();
  let steps=0,complete=true;
  function enqueue(s){
    const area=region(s);
    const mask=relevant.reduce((m,id,i)=>enabled(s,id)?m|(1<<i):m,0);
    const key=area.id+':'+mask;
    if(seen.has(key)) return;
    if(seen.size>=maxStates){complete=false;return;}
    seen.add(key);
    visited.add(s.map);
    queue.push({area,map:s.map,phase:s.phase,away:s.away,items:s.items,flags:s.flags});
  }
  function branch(script,pc,yes){
    const key=script+':'+pc;
    outcomes.set(key,(outcomes.get(key)??0)|(yes?2:1));
  }
  enqueue(start(world));
  search: for(const {area,map,items,flags,phase,away} of queue){
    for(const pos of area.moves??[]){
      const step={map,items,flags,phase,away,look:[],...pos};
      const m=world.maps[map];
      advanceTown(m,step);
      const drop=world.combat?.enemies[m.encounter?.enemy]?.drop;
      if(drop&&conditions.has(drop)&&!items.includes(drop)&&m.rows[pos.y][pos.x]==='f'){
        enqueue({...step,items:[...items,drop]});
        if(!complete) break search;
        if(m.encounter.chance===100) continue;
      }
      enqueue(step);
      if(!complete) break search;
    }
    for(const [target,pos] of area.actions){
      reached.add(target);
      const s={...start(world),map,phase,away,...pos,items:[...items],flags:{...flags},
        event:{script:target.script,pc:0}};
      // Explore both buying and declining. As with combat, this is a
      // structural reachability check, not a proof of sufficient gold.
      const paths=[s];
      while(paths.length){
        const path=paths.pop();
        while(path.event){
          if(steps>=maxSteps){complete=false;break search;}
          steps++;
          const [op]=world.scripts[path.event.script][path.event.pc];
          execute(world,path,branch);
          if(op==='BATTLE'){
            const drop=path.battle.foe.drop;
            if(drop&&!path.items.includes(drop)) path.items.push(drop);
            delete path.battle;
          }
          if(op==='BUY') for(const [,id] of stock(world,path)){
            if(!conditions.has(id)||path.items.includes(id)) continue;
            const bought=structuredClone(path);
            bought.items.push(id);
            paths.push(bought);
          }
        }
        if(!path.cleared) enqueue(path);
        if(!complete) break search;
      }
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
