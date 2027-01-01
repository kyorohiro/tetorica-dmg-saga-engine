import {indexDepartures,indexRecruitments,partyTransitions} from '../viewer/party.mjs';
import {addBattles} from '../viewer/battles.mjs';
import {hex, openRom} from '../viewer/maps.mjs';
import {arcPoints,commands} from '../viewer/terrain.mjs';

import {dialogue} from '../viewer/dialogue.mjs';
import {scriptEntry} from '../viewer/movement.mjs';
import {indexSound} from '../viewer/sound.mjs';

function link(rom, type, number) {
  const entry=scriptEntry(rom,type,number);
  return {type,number,entry};
}

const size = 0x4000;
export async function importProject(file) {
  const {rom, maps} = await openRom(file);
  const files = new Map();
  for (let i=0; i<16; i++) files.set('banks/'+hex(i)+'.bin', rom.slice(i*size,(i+1)*size));
  const placements = new Map();
  for (const map of maps) {
    const id = hex(map.address);
    const {rows, ...header} = map;
    const terrain=commands(rom,map.address);
    if(terrain.ops.some(o=>o.op===5)){
      terrain.arcs=Object.fromEntries(Array.from({length:7},(_,i)=>[i+1,arcPoints(rom,i+1)]));
    }
    const base=0x1f000+terrain.set*32;
    const attributes=Array.from(rom.subarray(base,base+32));
    files.set('maps/'+id+'.json', {...header,terrain,attributes});
    // Preserve aliases when multiple headers lead to the same physical row.
    files.set('npc/'+id+'.json', rows.map(row => {
      if (!placements.has(row.pc)) placements.set(row.pc,row);
      return placements.get(row.pc);
    }));
  }
  for (const {address,rows,entries} of maps) {
    const events=[
      ...rows.map(r=>({source:'NPC',index:r.number,...link(rom,r.type,r.event)})),
      ...entries.map(r=>({source:'地形',index:r.index,...link(rom,r.type,r.arg),
        target:r.target,saved:r.saved}))
    ];
    if(address===0x4833){
      for(const event of events){
        if(event.source!=='NPC'||event.type!==1||event.number!==8)continue;
        const steps=dialogue(rom,event.entry,[]).steps;
        const [name,text,end]=steps;
        if(steps.length===3&&name.op===0x1f&&name.arg===0&&text.run&&end.op===0){
          const start=(text.bank-1)*size+text.pc;
          event.page={partyIndex:name.arg,text:text.run.text,codes:Array.from(rom.subarray(start,start+text.run.length))};
        }
      }
    }
    if (events.length) files.set('events/'+hex(address)+'.json',events);
  }
  addBattles(files,rom,maps);
  indexRecruitments(files,rom);
  indexDepartures(files,rom);
  partyTransitions(files,rom);
  indexSound(files,rom);
  function assemble() {
    const bytes = new Uint8Array(16*size);
    for (let i=0; i<16; i++) bytes.set(files.get('banks/'+hex(i)+'.bin'),i*size);
    for (const [pc,{x,y}] of placements) {
      for (const [index,value] of [x,y].entries()) {
        if (!Number.isInteger(value) || value<0 || value>63) throw RangeError('座標は 0〜63 の整数です。');
        const at=6*size+pc+2+index;
        bytes[at]=(bytes[at]&0xc0)|value;
      }
    }
    return bytes;
  }
  if (!assemble().every((v,i)=>v===rom[i])) throw Error('復元結果が原本と一致しません。');
  return {rom,maps,files, assemble, ids:maps.map(m=>hex(m.address))};
}
