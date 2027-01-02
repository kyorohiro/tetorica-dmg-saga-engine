import assert from 'node:assert/strict';
import {openingButtons} from '../docs/reference/opening.mjs';

// Check each cell against a real A press, restoring the cursor between trials.
export async function nameCodes(wasm,rom){
  const gb=(await WebAssembly.instantiate(wasm)).instance.exports;
  gb._initialize();
  new Uint8Array(gb.memory.buffer,gb.image(),rom.length).set(rom);
  assert.ok(gb.boot());
  const memory=new Uint8Array(gb.memory.buffer);
  const ram=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  for(let f=1;f<=1636;f++)assert.ok(gb.frame(openingButtons(f)));
  assert.deepEqual([ram[0x7ca],ram[0x7d6],ram[0x200]],[165,1,0x8a]);
  function key(k){
    for(let i=0;i<10;i++)assert.ok(gb.frame(i<3?k:0));
  }
  const codes=new Set();
  for(let y=0;y<11;y++){
    const row=memory.slice();
    for(let x=0;x<15;x++){
      const before=memory.slice();
      const id=ram[0x1400+15*y+x];
      key(1);
      assert.deepEqual([ram[0x7d6],ram[0x201]],[2,id]);
      codes.add(id);
      memory.set(before);
      if(x<14)key(16);
    }
    memory.set(row);
    if(y<10)key(128);
  }
  assert.equal(codes.size,164);
  return codes;
}
