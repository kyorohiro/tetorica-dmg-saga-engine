import test from 'node:test';
import assert from 'node:assert/strict';
import {drawNpcMove} from '../docs/reference/field.mjs';
import {nativeDraws} from './talk-helper.mjs';

test('NPC draw: gate, slot flags and direction consume separate wrapping cursors',t=>{
  const table=Uint8Array.from({length:256},(_,i)=>i);
  const frames=[],expected=[];
  for(const gate of [0,1,2,3])for(let slot=0;slot<16;slot++)for(const flag of [0,64,128,192]){
    const ram=new Uint8Array(8192);
    ram[0xa1]=gate-1;
    ram[0xa0]=slot-1;
    ram[0xc0+slot]=255;
    ram[0x600+16*slot]=flag|12;
    frames.push(ram.slice());
    const result=drawNpcMove(ram,table);
    assert.deepEqual(result,gate?undefined:flag?{slot}:{slot,direction:0});
    assert.equal(ram[0xa1],gate);
    assert.equal(ram[0xa0],gate?(slot-1)&255:slot);
    assert.equal(ram[0xc0+slot],gate||flag?255:0);
    expected.push(gate?0:slot+1,gate||flag?0:1,ram[0xa1],ram[0xa0],...ram.slice(0xc0,0xd0));
  }
  assert.deepEqual(nativeDraws(t,table,frames),Buffer.from(expected));
});
