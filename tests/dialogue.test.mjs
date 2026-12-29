import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {dialogue} from '../viewer/dialogue.mjs';
import {inventory} from '../viewer/maps.mjs';
import {scriptEntry} from '../viewer/movement.mjs';

const start={bank:1,pc:0x4100};
test('State writes saturate and stay local, range endpoints are inclusive',()=>{
  const rom=new Uint8Array(0x8000), values=new Uint8Array(32);
  rom.set([0x13,0,0x14,1,0xff,0x12,1,0x15,2,0x35,0x80,0,0,0,0x4e],start.pc);
  for (const n of [2,3,4,5,6]) {
    values[2]=n;
    const {steps,end}=dialogue(rom,start,values);
    assert.deepEqual(steps.slice(0,3).map(s=>s.after),[0,15,15]);
    assert.equal(values[1],0);
    assert.equal(steps.at(-1).pc,n>=3 && n<=5 ? 0x410a : 0x410e);
    assert.equal(end,'text');
  }
});

test('Stop at repeated calls, unknown instructions and truncated operands',()=>{
  const rom=new Uint8Array(0x40000), values=new Uint8Array(32);
  const entry={bank:10,pc:0x4100};
  rom.set([0,0x41],10*16384);
  rom.set([0x19,1,0],10*16384+256);
  assert.equal(dialogue(rom,entry,values).end,'revisit');
  assert.equal(dialogue(rom,start,values).end,'unsupported');
  rom[0x7fff]=0x15;
  assert.equal(dialogue(rom,{bank:1,pc:0x7fff},values).end,'boundary');
});

const file='w/roms/SaGa2.gb';
test('Local normal entries, forced placement and zero progress',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file), values=new Uint8Array(32), counts={};
  const checks=new Set();
  let total=0;
  for (const {rows} of inventory(rom.subarray(7*16384,8*16384))) {
    for (const row of rows) {
      const entry=scriptEntry(rom,row.type,row.event);
      if (entry.kind!=='script') continue;
      const {steps,end}=dialogue(rom,entry,values);
      counts[end]=(counts[end]??0)+1;
      if (steps[0].op===0x15) {
        total++;
        checks.add(entry.bank+':'+entry.pc);
      }
    }
  }
  assert.deepEqual([total,checks.size],[48,17]);
  assert.deepEqual(counts,{unsupported:199,text:194,exception:37});
});
