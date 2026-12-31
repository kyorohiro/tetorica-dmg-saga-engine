import {fifthMember} from './party.mjs';
import {enemyRecord,abilityRecord} from './enemies.mjs';
import {evaluate,hex} from './maps.mjs';
import {dialogue,eventRoutes} from './dialogue.mjs';

// A script may reach 09 even when its NPC is absent. Try the placement
// range without losing the branch or changing the recorded answers.
function alignPlacement(rom,rows,event,route){
  if(event.source!=='NPC') return;
  const {condition:c}=rows.find(r=>r.number===event.index);
  if(!('id' in c)) return;
  const state=Object.assign(new Uint8Array(32),route.initial);
  const placed=()=>evaluate(rows,state,[]).some(r=>r.number===event.index && r.slot);
  if(placed()) return;
  for(let value=c.min;value<=c.max;value++){
    state[c.id]=value;
    if(!placed()) continue;
    const {steps,end}=dialogue(rom,event.entry,state.slice(),route.answers);
    const last=steps.at(-1);
    if(end==='battle' && last.bank===route.bank && last.pc===route.pc){
      route.initial={...route.initial,[c.id]:value};
      return;
    }
  }
}

// Keep one replay per entry and battle instruction, preferring zero state.
function calls(rom, events, rows) {
  const result=[];
  events.forEach(({entry},eventIndex)=>{
    if(entry.kind!=='script') return;
    const found=new Map();
    for(const {initial,answers,inputs,steps,end} of eventRoutes(rom,entry,{battleIndex:true})){
      if(end!=='battle') continue;
      const {bank,pc,encounter}=steps.at(-1);
      const key=bank+':'+pc;
      if(found.has(key) && (Object.keys(initial).length || !Object.keys(found.get(key).initial).length)) continue;
      found.set(key,{eventIndex,bank,pc,initial,answers,inputs,argument:encounter});
    }
    for(const route of found.values()){
      alignPlacement(rom,rows,events[eventIndex],route);
      result.push(route);
    }
  });
  return result;
}

export function addBattles(files,rom,maps) {
  // 00:2AE6, after the encounter check. Count every starting RNG index.
  const weights=Array(8).fill(0);
  for(const roll of rom.subarray(0x3c000,0x3c100)) {
    let column=0;
    while(column<7 && roll<rom[0x36560+column]) column++;
    weights[column]++;
  }
  const formations=Array.from({length:256},(_,id)=>{
    const pc=0x6c70+5*(id&127);
    const variant=pc+3+(id>>7);
    const flags=rom[0x30000+variant];
    const groups=[0,1,2].map(i=>{
      const range=rom[0x36ef0+3*(flags&31)+i];
      return {enemy:rom[0x30000+pc+i],min:range>>4,max:range&15};
    });
    const formation={id,pc,variant,flags,escapeBlocked:Boolean(flags&32),groups,maps:[]};
    files.set('formations/'+hex(id)+'.json',formation);
    return formation;
  });
  const enemies=new Map();
  for(const {id,groups} of formations) {
    for(const {enemy,max} of groups) {
      if(!max) continue;
      if(!enemies.has(enemy)) enemies.set(enemy,enemyRecord(rom,enemy));
      const refs=enemies.get(enemy).formations;
      if(!refs.includes(id)) refs.push(id);
    }
  }
  const abilities=new Map();
  for(const id of [...enemies.keys()].sort((a,b)=>a-b)) {
    const enemy=enemies.get(id);
    files.set('enemies/'+hex(id)+'.json',enemy);
    for(const n of new Set(enemy.abilities)) {
      if(!abilities.has(n)) abilities.set(n,abilityRecord(rom,n));
      abilities.get(n).enemies.push(id);
    }
  }
  for(let state=1;state<=11;state++) {
    const member=fifthMember(rom,state);
    files.set('party/'+hex(state)+'.json',member);
    for(const n of new Set(member.slots.map(slot=>slot.item))) {
      if(n===255) continue;
      if(!abilities.has(n)) abilities.set(n,abilityRecord(rom,n));
      (abilities.get(n).members??=[]).push(state);
    }
  }
  for(const id of [...abilities.keys()].sort((a,b)=>a-b))
    files.set('abilities/'+hex(id)+'.json',abilities.get(id));

  for(const {address} of maps) {
    const key=hex(address)+'.json';
    const at=0x18000+address;
    const table=Boolean(rom[at+3]&64);
    const row=table?rom[at+4]:null;
    const slots=table?weights.map((weight,column)=>({
      formation:rom[0x36570+8*row+column],weight
    })):[];
    const events=calls(rom,files.get('events/'+key)??[],files.get('npc/'+key));
    files.set('battles/'+key,{row,walk:table?rom[at+5]:null,slots,events});
    const refs=new Set(slots.map(s=>s.formation));
    for(const {argument} of events) if(argument!==255) refs.add(argument);
    for(const id of refs) formations[id].maps.push(address);
  }
}
