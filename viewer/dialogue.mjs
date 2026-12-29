import {scriptEntry} from './movement.mjs';

import {textRun} from './text.mjs';

// Follow the initial path through the first text run. No persistent writes.
export function dialogue(rom, entry, values) {
  const state=values.slice(), steps=[], seen=new Set();
  let {bank,pc}=entry;
  for (let i=0;i<32;i++) {
    const offset=(bank-1)*0x4000+pc;
    if (pc<0x4000 || pc>=0x8000 || offset>=rom.length) return {steps,end:'boundary'};
    if (seen.has(offset)) return {steps,end:'revisit'};
    seen.add(offset);
    const op=rom[offset], step={bank,pc,op};
    steps.push(step);
    if (op>=0x4e) {
      step.run=textRun(rom,bank,pc);
      return {steps,end:'text'};
    }
    if (![0x12,0x13,0x14,0x15,0x19].includes(op)) return {steps,end:'unsupported'};
    const size=op<0x14 ? 2 : 3;
    if (pc+size>0x8000 || offset+size>rom.length) return {steps,end:'boundary'};
    const a=rom[offset+1], b=rom[offset+2];
    pc+=size;
    if (op===0x19) {
      Object.assign(step,{type:a,event:b});
      if (a===7) {
        // 388C starts at the type byte. 3E10 handles one pair, then 14C0 restores PC.
        step.writes=b<0x40 ? [[0xffb0,b],[0xc31a,b]] :
          b<0x80 ? [[0xffb1,b-0x40]] : [[0xffb2,b-0x80]];
        continue;
      }
      const next=scriptEntry(rom,a,b);
      if (next.kind!=='script') return {steps,end:next.kind};
      bank=next.bank;
      pc=next.pc;
      continue;
    }
    const id=a&31, value=state[id];
    Object.assign(step,{id,value});
    if (op===0x15) {
      const min=b>>4,max=b&15,pass=value>=min && value<=max;
      Object.assign(step,{min,max,pass});
      if (!pass) pc+=4;
    } else {
      state[id]=op===0x12 ? Math.min(15,value+1) : op===0x13 ? Math.max(0,value-1) : b&15;
      step.after=state[id];
    }
  }
  return {steps,end:'limit'};
}
