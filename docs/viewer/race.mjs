import {dialogue} from './dialogue.mjs';
import {scriptEntry} from './movement.mjs';

// Japanese Rev 0. Compare independent checkpoints, not a simulation of a race.
export const raceMaps=[0x5a5e,0x5a89,0x5ab7,0x5ae5];

export function raceComparison(rom,maps,values) {
  const lobby=maps.find(m=>m.address===0x59e8);
  const gates=raceMaps.map((address,i)=>maps.find(m=>m.address===address)
    ?.entries.find(e=>e.type===1 && e.arg===0xc9+i));
  if (!lobby || gates.some(e=>!e)) return [];
  return lobby.rows.filter(r=>r.type===1 && r.event>=0xc2 && r.event<=0xc5).map(row=>{
    const {steps}=dialogue(rom,scriptEntry(rom,row.type,row.event),values,[0]);
    const mount=steps.flatMap(s=>s.events??[]).find(e=>e.vehicle);
    const speed=mount.writes.find(([address])=>address===0xc43f)[1];
    const state=values.slice();
    state[0x13]=state[0x1f]=mount.vehicle;
    const encounters=gates.map(gate=>{
      const {steps,end}=dialogue(rom,scriptEntry(rom,gate.type,gate.arg),state);
      if (end==='battle') return steps.at(-1).encounter;
      return end==='finished' ? null : undefined;
    });
    // Start at the first gate minimum. CC tests the count after its first award.
    let total=59;
    const rewards=encounters.map((battle,i)=>{
      if (battle===null) return [];
      if (battle===undefined || total===undefined) return total=undefined;
      const gate=gates[i];
      const result=dialogue(rom,scriptEntry(rom,gate.type,gate.arg),state,[0,total+1]);
      if (result.end!=='finished') return total=undefined;
      const ids=result.steps.flatMap(s=>s.events??[]).filter(e=>e.type===10).map(e=>e.arg);
      total+=ids.length;
      return ids;
    });
    return {vehicle:mount.vehicle,price:steps.find(s=>s.price!=null)?.price??0,
      speed,updates:16/speed,encounters,rewards,total};
  });
}
