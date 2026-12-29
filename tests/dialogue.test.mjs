import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {dialogue,dialogueBlocks} from '../docs/viewer/dialogue.mjs';
import {inventory} from '../docs/viewer/maps.mjs';
import {scriptEntry} from '../docs/viewer/movement.mjs';

const start={bank:1,pc:0x4100};
test('State writes saturate and stay local, range endpoints are inclusive',()=>{
  const rom=new Uint8Array(0x8000), values=new Uint8Array(32);
  rom.set([0x13,0,0x14,1,0xff,0x12,1,0x15,2,0x35,0x80,0,0,0,0x4e],start.pc);
  for (const n of [2,3,4,5,6]) {
    values[2]=n;
    const {steps,end}=dialogue(rom,start,values);
    assert.deepEqual(steps.slice(0,3).map(s=>s.after),[0,15,15]);
    assert.equal(values[1],0);
    assert.equal(steps.find(s=>s.run).pc,n>=3 && n<=5 ? 0x410a : 0x410e);
    assert.equal(end,'finished');
  }
});

test('Stop at repeated calls, unknown instructions and truncated operands',()=>{
  const rom=new Uint8Array(0x40000), values=new Uint8Array(32);
  const entry={bank:10,pc:0x4100};
  rom.set([0,0x41],10*16384);
  rom.set([0x19,1,0],10*16384+256);
  assert.equal(dialogue(rom,entry,values).end,'revisit');
  rom[start.pc]=0x02;
  assert.equal(dialogue(rom,start,values).end,'unsupported');
  rom[0x7fff]=0x15;
  assert.equal(dialogue(rom,{bank:1,pc:0x7fff},values).end,'boundary');
});

const file='w/roms/SaGa2.gb';
test('Local normal entries, forced placement and zero progress',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file), values=new Uint8Array(32), counts={};
  const checks=new Set(), branches=[{},{}];
  let total=0, with07=0, withUnknown=0, withText=0, withReturn=0, finishedText=0, withBit=0, withPrefix=0;
  for (const {rows} of inventory(rom.subarray(7*16384,8*16384))) {
    for (const row of rows) {
      const entry=scriptEntry(rom,row.type,row.event);
      if (entry.kind!=='script') continue;
      const {steps,end}=dialogue(rom,entry,values);
      if (end==='search' || (end==='counter' && steps.at(-1).op===0x45)) {
        const last=steps.at(-1);
        for (const answer of [0,1]) {
          const result=dialogue(rom,entry,values,[answer]);
          assert.equal(result.steps[steps.length].pc,last.pc+(answer ? 2 : 6));
          if (last.op===0x45) assert.equal(result.end,'battle');
        }
      } else if (end==='counter') {
        const last=steps.at(-1);
        for (const skip of [0,1]) {
          const result=dialogue(rom,entry,values,[last.threshold-1+skip]);
          assert.equal(result.steps[steps.length].pc,last.pc+2+4*skip);
          const bucket=branches[skip];
          bucket[result.end]=(bucket[result.end]??0)+1;
        }
      }
      if (steps.some(s=>s.bit!=null)) withBit++;
      if (steps.some(s=>s.op===0x20)) withPrefix++;
      if (steps.some(s=>s.type===7 && s.writes)) with07++;
      if (steps.some(s=>s.run?.unknown)) withUnknown++;
      if (steps.some(s=>s.run)) {
        withText++;
        if (end==='finished') finishedText++;
      }
      if (steps.some(s=>s.resume)) withReturn++;
      counts[end]=(counts[end]??0)+1;
      if (steps[0].op===0x15) {
        total++;
        checks.add(entry.bank+':'+entry.pc);
      }
    }
  }
  assert.deepEqual(branches,[{finished:17,exception:4},{finished:6,exception:15}]);
  assert.deepEqual([withBit,withPrefix],[107,69]);
  assert.deepEqual([total,checks.size],[48,17]);
  assert.deepEqual(counts,{search:5,battle:54,choice:35,counter:24,finished:268,exception:44});
  assert.deepEqual([with07,withUnknown,withText,withReturn,finishedText],[31,110,284,134,193]);
});

test('Field event 07 writes its argument by range and resumes after the pair',()=>{
  const rom=new Uint8Array(0x8000);
  for (const [arg,writes] of [
    [0,[[0xffb0,0],[0xc31a,0]]],[63,[[0xffb0,63],[0xc31a,63]]],
    [64,[[0xffb1,0]]],[127,[[0xffb1,63]]],[128,[[0xffb2,0]]],[255,[[0xffb2,127]]]
  ]) {
    rom.set([0x19,7,arg,0x80,0x06],start.pc);
    const {steps,end}=dialogue(rom,start,new Uint8Array(32));
    assert.equal(end,'finished');
    assert.deepEqual(steps[0].writes,writes);
    assert.equal(steps[1].pc,start.pc+3);
    assert.equal(steps[1].run.text,'0');
  }
});

test('Kana, table-driven marks and unknown glyphs stop before the next opcode',()=>{
  const rom=new Uint8Array(0x40000);
  rom[0x3faa0]=0x8f;
  rom[0x3fac7]=0xd9;
  rom[0x3fac8]=0xa3;
  rom[0x3fad1]=0xd9;
  rom.set([0x8a,0xbc,0x4e,0x75,0x76,0x7f,0xd8,0x4d,0x80],start.pc);
  const {steps}=dialogue(rom,start,[]);
  assert.deepEqual(steps[0].run,{text:'あアがボぱポ[$D8]',length:7,unknown:1});
});

test('Text cannot cross a bank or exceed 64 bytes',()=>{
  const rom=new Uint8Array(0xc000).fill(0x80);
  assert.equal(dialogue(rom,start,[]).steps[0].run.length,64);
  assert.equal(dialogue(rom,{bank:1,pc:0x7fff},[]).steps[0].run.length,1);
});

test('Nested calls restore bank and PC and allow a second call to the same text',()=>{
  const rom=new Uint8Array(0x40000);
  rom.set([0x19,1,0,0x19,1,0,0x31,0x83,0],start.pc);
  rom.set([0,0x41],10*16384);
  rom.set([0x81,0x19,0,0,0x0e],10*16384+256);
  rom.set([0,0x42],11*16384);
  rom.set([0x82,0],11*16384+512);
  const {steps,end}=dialogue(rom,start,[]);
  assert.equal(end,'finished');
  assert.deepEqual(dialogueBlocks(steps),['12123']);
  assert.deepEqual(steps.filter(s=>s.resume).map(s=>s.resume.pc),[0x4104,0x4103,0x4104,0x4106]);
});

test('Line advances, waits, window close and unsupported control delimit the preview',()=>{
  const rom=new Uint8Array(0x8000);
  rom.set([0x80,5,0x81,6,0x82,11,13,0x83,13,0x84,0x02,0x85],start.pc);
  const {steps,end}=dialogue(rom,start,[]);
  assert.deepEqual(dialogueBlocks(steps),['0\n1\n\n2','3','4']);
  assert.equal(end,'unsupported');
  rom.fill(0x31,start.pc);
  assert.equal(dialogue(rom,start,[]).end,'limit');
});

test('4B reads a little-endian pointer, indents, and restores the caller after 00',()=>{
  const rom=new Uint8Array(0x40000);
  rom.set([0x4b,0xff,0x81,0],start.pc);
  rom.set([0x34,0x56],0x3c270+2*255);
  rom.set([0x36,2,0x80,0],0x3d634);
  const {steps,end}=dialogue(rom,start,[]);
  assert.equal(end,'finished');
  assert.equal(steps[0].bit,255);
  assert.deepEqual(steps[3].resume,{bank:1,pc:start.pc+2});
  assert.deepEqual(dialogueBlocks(steps),['　　01']);
  rom[0x3c270+2*255+1]=0x80;
  assert.equal(dialogue(rom,start,[]).end,'invalid');
});

test('20 trims only trailing FF for one 21 field and keeps RAM inserts symbolic',()=>{
  const rom=new Uint8Array(0x40000);
  rom.set([0x20,0x21,255,2,0x21,255,2,0x20,0x1f,6,0x1f,0,0x80,0],start.pc);
  rom.set([0x81,255,0x82,255,255,255,255,255],0x3eec0+16);
  const {steps,end}=dialogue(rom,start,[]);
  assert.equal(end,'finished');
  assert.deepEqual(steps.map(s=>s.pc-start.pc),[0,4,7,10,12,13]);
  assert.equal(steps[0].run.text,'1　2');
  assert.equal(steps[1].run.text,'1　2'+'　'.repeat(5));
  assert.equal(steps[2].source,'$C220');
  assert.equal(steps[3].source,'パーティー順 1');
  assert.match(dialogueBlocks(steps)[0],/〔名前 .*〕0$/);
});

test('No speculative operand consumption across banks or unknown 20 targets',()=>{
  const rom=new Uint8Array(0x40000);
  for (const bytes of [[0x11],[0x17],[0x45],[0x1a],[0x3f],[0x3f,1],[0x09],[0x18],[0x4b],[0x36],[0x20],[0x20,0x1f],[0x20,0x21,255]]) {
    const pc=0x8000-bytes.length;
    rom.set(bytes,pc);
    assert.equal(dialogue(rom,{bank:1,pc},[]).end,'boundary');
  }
  for (const bytes of [[0x20,0x19],[0x20,0x1f,10],[0x21,0x11]]) {
    rom.set(bytes,start.pc);
    assert.equal(dialogue(rom,start,[]).end,'unsupported');
  }
});

test('16 pauses at each decision and skips bytes, not instructions',()=>{
  const rom=new Uint8Array(0x8000);
  rom.set([0x80,0x16,0x18,255,0x18,8,0x81,0x16,0,0,0,0,0x82,0],start.pc);
  assert.equal(dialogue(rom,start,[]).end,'choice');
  const first=dialogue(rom,start,[],[0]);
  assert.equal(first.end,'choice');
  assert.deepEqual(first.steps.filter(s=>s.bit!=null).map(s=>[s.bitAddress,s.bit]),[[0xc33c,255],[0xc31e,8]]);
  assert.deepEqual(dialogueBlocks(first.steps),['0','1']);
  const second=dialogue(rom,start,[],[1,1]);
  assert.equal(second.end,'finished');
  assert.deepEqual(second.steps.map(s=>s.pc-start.pc),[0,1,6,7,12,13]);
  assert.deepEqual(dialogueBlocks(second.steps),['0','1','2']);
});

test('09 distinguishes the high bit from FF and requires an explicit normal return',()=>{
  const rom=new Uint8Array(0x8000);
  for (const [id,record,variant] of [[1,0x6c75,0x6c78],[129,0x6c75,0x6c79],[255,undefined,undefined]]) {
    rom.set([9,id,0x80,0],start.pc);
    const {steps,end}=dialogue(rom,start,[]);
    assert.equal(end,'battle');
    assert.equal(steps.length,1);
    assert.deepEqual([steps[0].encounter,steps[0].record,steps[0].variant],[id,record,variant]);
    assert.equal(dialogue(rom,start,[],[1]).end,'battle');
    assert.equal(dialogue(rom,start,[],[0]).steps[1].pc,start.pc+2);
  }
});

test('1A reuses the same byte, including zero, and wraps the threshold at FF',()=>{
  const rom=new Uint8Array(0x8000);
  rom.set([0x1a,0xff,0,0,0,0,0x1a,0,0x10,0x3f,0x34,0x12,0x1a,254,0,0,0,0,0],start.pc);
  for (const value of [undefined,-1,1.5,256]) {
    const result=dialogue(rom,start,[],[value]);
    assert.equal(result.end,'counter');
    assert.equal(result.steps[1].pc,start.pc+6);
  }
  for (const value of [0,1,254,255]) {
    const {steps,end}=dialogue(rom,start,[],[value]);
    assert.equal(end,'finished');
    assert.deepEqual(steps.filter(s=>s.op===0x1a).map(s=>s.skip),[4,value ? 4 : 0,value===255 ? 4 : 0]);
    if (!value) {
      assert.equal(steps[2].control,'refresh');
      assert.equal(steps[3].amount,0x1234);
      assert.equal(steps[4].pc,start.pc+12);
    }
  }
});

test('17 checks the optional fifth member and skips four bytes on a miss',()=>{
  const rom=new Uint8Array(0x8000);
  rom.set([0x17,0,0x14,0,1,0x31,0x17,255,0,0,0,0,0],start.pc);
  const pending=dialogue(rom,start,[0]);
  assert.equal(pending.end,'search');
  assert.equal(pending.steps[0].search,0);
  for (const match of [0,1]) {
    const result=dialogue(rom,start,[0],[match]);
    assert.equal(result.steps.at(-1).members,match ? 5 : 4);
    assert.equal(result.steps.at(-1).search,255);
    assert.equal(result.end,'search');
    assert.equal(dialogue(rom,start,[0],[match,0]).steps.at(-1).pc,start.pc+12);
  }
});

test('45 compares C2A1 without sharing the C2D9 value or incrementing FF',()=>{
  const rom=new Uint8Array(0x8000);
  rom.set([0x45,0,0x1a,0,0,0,0,0,0x45,255,0,0,0,0,0],start.pc);
  const pending=dialogue(rom,start,[],[1]);
  assert.equal(pending.end,'counter');
  assert.equal(pending.steps.at(-1).field,'C2A1');
  for (const value of [254,255]) {
    const {steps,end}=dialogue(rom,start,[],[1,value]);
    assert.equal(end,'finished');
    assert.equal(steps.at(-1).pc,start.pc+(value===254 ? 14 : 10));
  }
});

test('11 wraps zero and 38, 46 and 4A have no inline arguments',()=>{
  const rom=new Uint8Array(0x8000);
  rom.set([0x11,0,0x11,16,0x38,0x46,0x4a,0],start.pc);
  const {steps,end}=dialogue(rom,start,[15]);
  assert.equal(end,'finished');
  assert.deepEqual(steps.map(s=>s.pc-start.pc),[0,2,4,5,6,7]);
  assert.deepEqual(steps.slice(0,2).map(s=>s.updates),[512,32]);
  assert.equal(steps[2].member,0xef);
  assert.equal(steps[2].nameAddress,0x664c);
  assert.equal(steps[3].order,0xe4);
  assert.deepEqual(steps[4].writes,[[0xc765,3],[0xc31b,6]]);
});
