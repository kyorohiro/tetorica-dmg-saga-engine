import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline,inventory} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);

test('Local SM83: item counters during swaps and recovery',{
  skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false
},async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536);
  const call=createCpu(a=>{
    if(a<0x4000) return rom[a];
    if(a>=0x8000) return ram[a];
    const bank=ram[0x2100];
    assert.ok(bank===1 || bank===12);
    return rom[(bank-1)*0x4000+a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },0xfffe,0,0);
  const rows=inventory(rom.subarray(0x1c000,0x20000)).flatMap(m=>m.rows);
  const ids=new Set(rows.filter(r=>r.type===9 && r.event!==255).map(r=>r.event));
  assert.equal(ids.size,65);
  for(const id of ids){
    const initial=rom[0x33e80+id];
    const exempt=Boolean(rom[0x32f82+id*8]&128);
    for(const mode of [0,1,2,3]){
      ram[0xff88]=ram[0x2100]=1;
      ram[0xff9e]=mode;
      ram.set([id,13],0xc20f);
      ram.set([id,15],0xc2b9);
      const state=call.save();
      state.registers.set([0xc2,0x0f,0xc2,0xb9],2);
      call.restore(state);
      call(0x58cd);
      assert.equal(ram[0xc210],!exempt && (mode&1)?7:15);
      assert.equal(ram[0xc2ba],!exempt && (mode&2)?6:13);
    }
    ram[0xc205]=3;
    ram.fill(255,0xc211,0xc21f);
    ram[0xc210]=0;
    const state=call.save();
    state.registers[7]=0;
    call.restore(state);
    call(0x636c);
    assert.equal(ram[0xc210],exempt?0:initial>>1);
  }
});
