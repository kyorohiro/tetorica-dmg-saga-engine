import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {dialogue,dialogueBlocks} from '../docs/viewer/dialogue.mjs';
import {commands,drawTiles} from "../docs/viewer/terrain.mjs";
import {applyStep,flagCount,inventory,transfers,evaluate,exits} from '../docs/viewer/maps.mjs';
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
  const punctuation=[0,0];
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
      if (steps.some(s=>s.events?.some(e=>e.type===7 && e.writes))) with07++;
      if (steps.some(s=>s.run?.unknown)) withUnknown++;
      if (steps.some(s=>s.run?.text.includes('‥'))) punctuation[0]++;
      if (steps.some(s=>s.run?.text.includes('「'))) punctuation[1]++;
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
  assert.deepEqual(branches,[{finished:21},{finished:21}]);
  assert.deepEqual([withBit,withPrefix],[117,85]);
  assert.deepEqual([total,checks.size],[48,17]);
  assert.deepEqual(counts,{search:5,battle:62,choice:35,counter:24,finished:303,restart:1});
  assert.deepEqual([with07,withUnknown,withText,withReturn,finishedText],[54,0,303,145,228]);
  assert.deepEqual(punctuation,[75,93]);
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
    assert.deepEqual(steps[0].events[0].writes,writes);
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
  rom.set([0x8a,0xbc,0x4e,0x75,0x76,0x7f,0xe8,0xd8,0xd8,0xf7,0x4d,0x80],start.pc);
  const {steps}=dialogue(rom,start,[]);
  assert.deepEqual(steps[0].run,{text:'あアがボぱポ「‥‥[$F7]',length:10,unknown:1});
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
  for (const bytes of [[0x11],[0x17],[0x45],[0x1a],[0x3f],[0x3f,1],[0x09],[0x18],[0x40],[0x4b],[0x36],[0x20],[0x20,0x1f],[0x20,0x21,255]]) {
    const pc=0x8000-bytes.length;
    rom.set(bytes,pc);
    assert.equal(dialogue(rom,{bank:1,pc},[]).end,'boundary');
  }
  for (const bytes of [[0x20,0x19],[0x20,0x36]]) {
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
  const rom=new Uint8Array(0x38000);
  rom[0x36c79]=0x20;
  for (const [id,record,variant] of [[1,0x6c75,0x6c78],[129,0x6c75,0x6c79],[255,undefined,undefined]]) {
    rom.set([9,id,0x80,0],start.pc);
    const {steps,end}=dialogue(rom,start,[]);
    assert.equal(end,'battle');
    assert.equal(steps[0].escapeBlocked,id===255?undefined:id===129);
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

test('Field stream has two- and three-byte events, then consumes exactly one FF',()=>{
  const rom=new Uint8Array(0x8000);
  rom.set([0x19,0xf0,3,0xf1,0xff,0xf2,0,0xf5,1,255,0xf6,2,3,255,0x80,0],start.pc);
  const {steps,end}=dialogue(rom,start,[]);
  assert.equal(end,'finished');
  const first=steps[0];
  assert.deepEqual(first.events.map(e=>e.pc-start.pc),[1,3,5,7,10]);
  assert.deepEqual(first.events.slice(-2).map(e=>e.extra),[255,3]);
  assert.equal(first.terminator,start.pc+13);
  assert.equal(first.fieldReturn,start.pc+14);
  assert.equal(steps[1].pc,first.fieldReturn);
  assert.deepEqual(dialogueBlocks(steps),['0']);
});

test('F0 04, F7 and map transfers end the stream without consuming dialogue bytes',()=>{
  const rom=new Uint8Array(0x8000);
  for (const [type,arg,expected] of [
    [5,1,{destination:0x4004}],[6,1,{destination:0x4404}],[6,255,{saved:true}],
    [14,2,{destination:0x6f88}],[0xf0,4,{}],[0xf7,0xab,{writes:[[0xc43b,0x20]]}]
  ]) {
    rom.set([0x19,0xf1,0,type,arg,0x80,0],start.pc);
    const {steps,end}=dialogue(rom,start,[]);
    assert.equal(end,'finished');
    assert.deepEqual(steps[0].events[1],{pc:start.pc+3,type,arg,...expected});
    assert.equal(steps[1].pc,start.pc+5);
  }
});

test('19 0B resumes after an item ID and stops on missing counts or unknown FF',()=>{
  const rom=new Uint8Array(0x40000);
  rom.set([0x19,11,0x1d,0x80,0],start.pc);
  rom[0x33e9d]=0xfe;
  rom.set([0,0x41],0x28000);
  rom.set([0,0x42],0x2800e);
  rom.set([0x22,0,0],0x28200);
  rom.fill(0x82,0x3e728,0x3e730);
  const {steps,end}=dialogue(rom,start,[]);
  assert.equal(end,'finished');
  assert.equal(steps[0].events[0].item.uses,0xfe);
  assert.equal(steps[1].run.text,'22222222');
  assert.deepEqual(steps[2].resume,{bank:1,pc:start.pc+3});
  assert.equal(steps[3].pc,start.pc+3);
  assert.equal(dialogue(rom.subarray(0,0x33e9d),start,[]).end,'boundary');
  rom[start.pc+2]=255;
  assert.equal(dialogue(rom,start,[]).end,'exception');
});

test('0A increments a known C2D9 with wrap and keeps unknown values symbolic',()=>{
  const rom=new Uint8Array(0x2c000);
  rom.set([0,0x41],0x28000);
  rom.set([0,0x42],0x28004); // notification immediately returns
  rom.set([0x19,10,3,0x1a,0,0,0,0,0,0],start.pc);
  assert.equal(dialogue(rom,start,[]).end,'counter');
  rom.set([0x19,0xf0,0x17,0x19,10,3,0x1a,0,0,0,0,0,0],start.pc);
  const {steps}=dialogue(rom,start,[]);
  assert.equal(steps[1].events[0].slot,0xc2e0);
  assert.equal(steps[3].counter,1);
  assert.equal(steps[3].skip,4);
  rom.set([0x1a,0,0,0,0,0,0x19,10,13,0x1a,0,0],start.pc);
  assert.equal(dialogue(rom,start,[],[255]).steps[3].counter,0);
});

test('Field streams stop at boundaries, unknown events and limits, 4D does not resume',()=>{
  const rom=new Uint8Array(0xc000);
  for (const bytes of [[0x19,0xf6,1],[0x19,0xf1,2],[0x19,0xf1,2,0xf5,0]]) {
    const pc=0x8000-bytes.length;
    rom.set(bytes,pc);
    assert.equal(dialogue(rom,{bank:1,pc},[]).end,'boundary');
  }
  for (const bytes of [[0x19,10,14],[0x19,0xf1,0,0x30,0]]) {
    rom.set(bytes,start.pc);
    assert.equal(dialogue(rom,start,[]).end,'exception');
  }
  rom.fill(0xf1,start.pc+1);
  assert.equal(dialogue(rom,start,[]).end,'fieldLimit');
  rom.set([0x3e,0x4d,0x80,0],start.pc);
  const {steps,end}=dialogue(rom,start,[]);
  assert.equal(end,'restart');
  assert.deepEqual(steps.map(s=>s.op),[0x3e,0x4d]);
});

test('Transfer previews snapshot progress and bit flags without changing the viewer',()=>{
  const rom=new Uint8Array(8*0x4000), bank=rom.subarray(7*0x4000);
  bank.set([0,0x48,0xc1,0x82]);
  bank.set([0,0,0,128,0,255, 1,0x22,1,2,0,0, 128,187,3,4,0,0, 255],0x800);
  const transfer={events:[{type:5,destination:0x4000}]};
  const values=new Uint8Array(32), bits=new Uint8Array(flagCount);
  const [a,b,c,d]=transfers(rom,[transfer,{id:1,after:2},{bit:3,bitValue:1},transfer,
    {id:1,after:0},{events:[{saved:true},{type:14,arg:10,destination:0x6fa8}]}],values,bits);
  assert.deepEqual([a.address,a.x,a.y,a.direction],[0x4800,1,2,3]);
  assert.deepEqual([a,b].map(m=>m.occupants.map(r=>r.number)),[[2],[1]]);
  assert.deepEqual([a.bits[187],b.bits[187],b.bits[3]],[0,1,0]);
  assert.deepEqual([a.values[1],b.values[1],values[1],bits[3]],[0,2,0,0]);
  assert.deepEqual([c.address,c.x,c.y,c.direction,d.address],[0x4800,1,3,2,undefined]);
});

test('Local conversation transfers include maps outside the normal inventory',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file), values=new Uint8Array(32), bits=new Uint8Array(flagCount);
  const maps=inventory(rom.subarray(7*16384,8*16384));
  const extra=new Set(), counts={};
  for (const row of maps.flatMap(m=>m.rows)) {
    const entry=scriptEntry(rom,row.type,row.event);
    if (entry.kind!=='script') continue;
    for (const move of transfers(rom,dialogue(rom,entry,values).steps,values,bits)) {
      const kind=move.event.saved ? 'saved' : move.event.type;
      counts[kind]=(counts[kind]??0)+1;
      if (move.event.saved) continue;
      assert.ok(move.address>=0x4000 && move.address<0x8000);
      if (!maps.some(m=>m.address===move.address)) extra.add(move.address);
    }
  }
  assert.deepEqual(counts,{5:5,6:4,14:11,saved:6});
  assert.equal(extra.size,7);
});

test('37 requires an adjacent confirmed battle return',()=>{
  const rom=new Uint8Array(0x8000);
  rom.set([9,1,0x37,0x14,6,4,0],start.pc);
  assert.equal(dialogue(rom,start,[]).end,'battle');
  assert.equal(dialogue(rom,{...start,pc:start.pc+2},[]).end,'battleStatus');
  const {steps,end}=dialogue(rom,start,[],[0]);
  assert.equal(end,'finished');
  assert.equal(steps[1].checkBattle,true);
  assert.equal(steps[2].after,4);
  rom.set([9,1,0x12,6,0x37,0],start.pc);
  assert.equal(dialogue(rom,start,[],[0]).end,'battleStatus');
});

test('Local state 06 progression and the D7 return path',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file), bits=new Uint8Array(flagCount);
  const maps=inventory(rom.subarray(7*16384,8*16384));
  const map=a=>maps.find(m=>m.address===a);
  const values=new Uint8Array(32);
  function talk(a,event,answers=[]) {
    const row=evaluate(map(a).rows,values,bits).find(r=>r.event===event);
    assert.ok(row.slot);
    const entry=scriptEntry(rom,row.type,event);
    const {steps,end}=dialogue(rom,entry,values,answers);
    assert.equal(end,'finished');
    return steps;
  }
  values[6]=2;
  const moves=transfers(rom,talk(0x541f,0x86),values,bits);
  const entry=moves.find(m=>m.event.arg===0x73);
  assert.deepEqual([entry.address,entry.values[6],entry.values[4]],[0x54f7,3,6]);
  values.set(entry.values);
  bits.set(entry.bits);
  const links=a=>exits(map(a),drawTiles(commands(rom,a),values,rom));
  assert.equal(map(0x54f7).entries[0].target,0x54a2);
  assert.equal(links(0x54f7).length,0); // No numbered cells. Attribute links are tested separately.
  for (const [a,event,next,arg,target] of [
    [0x54a2,0x94,4,0xe2,0x547f],[0x547f,0x93,5],
    [0x547f,0x92,6,0xde,0x5463],[0x5463,0x91,7,0xda,0x5458],
    [0x5444,0x90,8]
  ]) {
    const steps=talk(a,event,event===0x93 ? [] : [0]);
    assert.equal(steps.some(s=>s.checkBattle),event!==0x93);
    for (const s of steps) {
      applyStep(s,values,bits);
    }
    assert.equal(values[6],next);
    if (arg) assert.equal(links(a).find(l=>l.entry.arg===arg).entry.target,target);
  }
  for (let state=0;state<16;state++) {
    values[6]=state;
    const link=links(0x5458).find(l=>l.entry?.arg===0xd7);
    assert.deepEqual([link.x,link.y,link.entry.target],[32,39,0x5444]);
    assert.equal(links(0x5444).filter(l=>!l.entry).length,state<3 ? 3 : 0);
  }
});

test('33 reads a little-endian price and stops at a truncated operand',()=>{
  const rom=new Uint8Array(0x8000);
  rom.set([0x33,0,1,0],start.pc);
  assert.equal(dialogue(rom,start,[]).steps[0].price,256);
  rom[0x7ffe]=0x33;
  assert.equal(dialogue(rom,{bank:1,pc:0x7ffe},[]).end,'boundary');
});

test('Local dragon choices set distinct riding slots before the same race transfer',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file);
  const lobby=inventory(rom.subarray(0x1c000,0x20000)).find(m=>m.address===0x59e8);
  const state=new Uint8Array(32), bits=new Uint8Array(flagCount);
  for (let i=0;i<4;i++) {
    const row=lobby.rows[2+3*i], entry=scriptEntry(rom,row.type,row.event);
    assert.deepEqual([row.x,row.y],[5+i*8,10]);
    const {steps,end}=dialogue(rom,entry,state,[0]);
    assert.equal(end,'finished');
    assert.equal(steps.find(s=>s.price!=null)?.price,[1000,800,600,undefined][i]);
    const mount=steps.flatMap(s=>s.events??[]).find(e=>e.vehicle);
    assert.deepEqual([mount.arg,mount.record,mount.writes.at(-1)[1]],[8+i,0xc2a9+4*i,8>>i]);
    const moves=transfers(rom,steps,state,bits);
    assert.equal(moves.length,1);
    const [move]=moves;
    assert.deepEqual([move.address,move.x,move.y,move.values[19],move.values[31]],[0x5a5e,3,55,i+1,i+1]);
    const declined=dialogue(rom,entry,state,[1]);
    assert.ok(!declined.steps.some(s=>s.price!=null || s.after!=null || s.events));
    assert.equal(state[31],0);
  }
});

test('44 compares zero too and requests a fresh FFB0 on the next read',()=>{
  const rom=new Uint8Array(0x8000);
  rom.set([0x44,0,0x44,1,0,0,0,0,0],start.pc);
  for(const bad of [undefined,-1,256,0.5]) assert.equal(dialogue(rom,start,[],[bad]).end,'counter');
  assert.equal(dialogue(rom,start,[],[0]).end,'counter');
  assert.equal(dialogue(rom,start,[],[0,1]).steps.at(-1).pc,start.pc+4);
  assert.equal(dialogue(rom,start,[],[0,0]).steps.at(-1).pc,start.pc+8);
  assert.equal(dialogue(rom,start,[],[1]).steps.at(-1).pc,start.pc+6);
});

test('47 reads the selected byte from bank 15 and consumes no operand',()=>{
  const rom=new Uint8Array(0x40000);
  rom.set([0x47,0],start.pc);
  for(const bad of [undefined,-1,256,0.5]) assert.equal(dialogue(rom,start,[],[bad]).end,'selection');
  for(const index of [0,1,254,255]){
    rom[0x3faee+index]=123;
    const {steps,end}=dialogue(rom,start,[],[index]);
    assert.equal(end,'finished');
    assert.equal(steps[1].pc,start.pc+1);
    assert.equal(steps[0].selectedValue,index===255?undefined:123);
  }
  const short=rom.subarray(0,0x3faee);
  assert.equal(dialogue(short,start,[],[0]).end,'boundary');
  assert.equal(dialogue(short,start,[],[255]).end,'finished');
});

test('40 clears a previously set bit only for subsequent transfers, 4C takes no argument',()=>{
  const rom=new Uint8Array(8*0x4000);
  rom.set([0,0x48,0,0],7*0x4000);
  rom.set([0,0,0,128,0,255,128,187,3,4,0,0,255],7*0x4000+0x800);
  const move=[0x19,5,0];
  rom.set([0x18,3,...move,0x40,3,...move,0x4c,0],start.pc);
  const {steps,end}=dialogue(rom,start,[]);
  assert.equal(end,'finished');
  assert.deepEqual(steps.at(-2).writes,[[0xc354,255]]);
  const bits=new Uint8Array(flagCount);
  const moves=transfers(rom,steps,new Uint8Array(32),bits);
  assert.deepEqual(moves.map(m=>[m.bits[187],m.occupants.length]),[[1,0],[0,1]]);
  assert.equal(bits[187],0);
});

test('Local 34 waits for party creation and both searches lead to 06:CF',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file), values=new Uint8Array(32);
  const entry=scriptEntry(rom,0,1);
  const pending=dialogue(rom,entry,values);
  assert.equal(pending.end,'creation');
  assert.equal(pending.steps.at(-1).pc,0x4695);
  const next=dialogue(rom,entry,values,[0]);
  assert.equal(next.end,'search');
  assert.equal(next.steps[pending.steps.length].pc,0x4696);
  assert.equal(next.steps.at(-1).search,0x17);
  for(const found of [0,1]){
    const {steps,end}=dialogue(rom,entry,values,[0,found]);
    assert.equal(end,'finished');
    const move=transfers(rom,steps,values,new Uint8Array(256)).at(-1);
    assert.equal(move.event.arg,0xcf);
    assert.equal(move.address,0x4833);
    assert.equal(move.values[0x1b],found?7:0);
  }
});

test('Local 05:D7 scripted entrances and state 06 assignments',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file);
  const maps=inventory(rom.subarray(0x1c000,0x20000));
  const targets=new Set([0x5444,0x5458,0x5463,0x547f,0x54a2,0x54f7]);
  const writes=new Set(), routes=new Set(), ends={}, selections={}, sites={};
  for(let n=0;n<16;n++){
    const state=new Uint8Array(32);
    state[6]=n;
    for(const m of maps){
      const roots=[...evaluate(m.rows,state,[]).filter(row=>row.slot),...m.entries];
      for(const row of roots){
        const entry=scriptEntry(rom,row.type,row.event??row.arg);
        if(entry.kind!=='script') continue;
        const paths=[[]];
        while(paths.length){
          const answers=paths.pop();
          assert.ok(answers.length<32);
          const {steps,end}=dialogue(rom,entry,state,answers);
          const last=steps.at(-1);
          if(end==='creation'){
            assert.deepEqual([m.address,last.bank,last.pc],[0x4800,11,0x4695]);
            paths.push([...answers,0]);
            continue;
          }
          if(end==='selection'){
            const site=last.bank.toString(16)+'/'+last.pc.toString(16);
            selections[site]=(selections[site]??0)+1;
            paths.push([...answers,0],[...answers,255]);
            continue;
          }
          if(end==='choice'||end==='search'||end==='battle'||end==='counter'){
            const t=last.threshold;
            const options=end==='battle'?[0]:end!=='counter'?[0,1]:
              last.op===0x44?[t,t^1]:[t-1,t];
            for(const value of options) paths.push([...answers,value]);
            continue;
          }
          const stop=end==='unsupported'?last.op.toString(16):end;
          ends[stop]=(ends[stop]??0)+1;
          let progress=n;
          for(const s of steps){
            const key=[m.address,row.type,row.event??row.arg,s.bank,s.pc].map(x=>x.toString(16)).join('/');
            if(s.op===0x40 || s.op===0x4c) sites[key]=(sites[key]??0)+1;
            if(s.id===6 && s.after!=null){
              if(s.after<3) assert.ok(s.value<3,key);
              progress=s.after;
              writes.add(key+'='+progress);
            }
            for(const e of s.events??[]){
              if(e.item){
                assert.equal(s.fieldReturn,s.pc+3);
                assert.ok(e.item.name);
                assert.equal(e.item.uses,rom[0x33e80+e.arg]);
                const itemSite=key+'='+e.arg.toString(16);
                sites[itemSite]=(sites[itemSite]??0)+1;
              }
              if(e.destination==null) continue;
              const dest=rom.readUInt16LE(0x18000+e.destination);
              if(targets.has(dest)) routes.add(key+'>'+dest.toString(16)+'='+progress);
            }
          }
        }
      }
    }
  }
  assert.deepEqual(selections,{'b/4786':147});
  assert.deepEqual(sites,{
    '486b/1/13/a/43be=1d':16,'4f1d/0/1d/b/49c5=78':16,'5822/1/b6/a/630f=79':16,
    '4cc9/1/44/a/4b3e':32,'4cc9/1/44/a/4b40':32,'4cc9/1/44/a/4b42':32,
    '6010/0/85/b/63e3':64,'634c/0/42/b/680f':16
  });
  assert.deepEqual(ends,{finished:8080});
  assert.deepEqual(writes,new Set([
    '5366/0/8/b/474c=1','53ac/0/29/b/4aeb=2','541f/1/86/a/58ba=3',
    '54a2/1/94/a/5baf=4','547f/1/93/a/5ba7=5','547f/1/92/a/5a45=6',
    '5463/1/91/a/5a3a=7','5444/1/90/a/59ee=8'
  ]));
  assert.deepEqual(routes,new Set(['541f/1/86/a/58df>54f7=3',
    ...Array.from({length:13},(_,i)=>'5321/0/57/b/561c>5444='+(3+i))]));
});

test('Dialogue flags share only C31D–C325 with placement flags',()=>{
  const state=new Uint8Array(32);
  for(let bit=0;bit<256;bit++){
    const flags=new Uint8Array(flagCount);
    const rom=new Uint8Array(0x8000);
    rom.set([0x18,bit,0x40,bit,0],start.pc);
    const {steps:[set,clear]}=dialogue(rom,start,state);
    applyStep(set,state,flags);
    assert.equal(flags.indexOf(1),184+bit);
    assert.equal(flags[bit],0);
    const rows=[{condition:{bit:255}},{condition:{bit:184}}];
    assert.deepEqual(evaluate(rows,state,flags).map(r=>!!r.slot),[bit!==71,bit!==0]);
    applyStep(clear,state,flags);
    assert.ok(!flags.some(Boolean));
  }
});

test('Relic notification reads each name from the active event, then resumes the caller',()=>{
  const rom=new Uint8Array(0x40000);
  rom.set([0,0x41],0x28000);
  rom.set([0,0x42],0x28004);
  rom.set([0x1c,0x20,0],0x28200);
  for(let id=0;id<14;id++){
    rom.set([0x80,0x19,10,id,0x81,0],start.pc);
    rom.fill(0x80+id%10,0x3ee40+id*8,0x3ee48+id*8);
    const {steps,end}=dialogue(rom,start,[]);
    assert.equal(end,'finished');
    assert.deepEqual(steps[3].resume,{bank:1,pc:start.pc+4});
    assert.deepEqual(dialogueBlocks(steps),['0',String(id%10).repeat(8),'1']);
  }
  assert.deepEqual(dialogueBlocks(dialogue(rom,{bank:10,pc:0x4200},[]).steps),['〔秘宝名 C71D〕']);
  rom[0x28201]=0x21;
  assert.equal(dialogue(rom,start,[]).end,'unsupported');
});

test('Recovery scope follows state 00 at the instruction, leaving input untouched',()=>{
  const rom=new Uint8Array(0x8000), state=new Uint8Array(32);
  state[0]=11;
  rom.set([0x3e,0x14,0,0,0x3e,0],start.pc);
  assert.deepEqual(dialogue(rom,start,state).steps.filter(s=>s.op===0x3e).map(s=>s.includeFifth),[true,false]);
  assert.equal(state[0],11);
});

test('Local Goddess joins before 06:4D but leaves before the recovery in event 00:42',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file), maps=inventory(rom.subarray(0x1c000,0x20000));
  const state=new Uint8Array(32), flags=new Uint8Array(flagCount);
  state[13]=3;
  const hall=maps.find(m=>m.address===0x6233);
  const row=evaluate(hall.rows,state,flags).find(r=>r.slot && r.number===8);
  assert.deepEqual([row.type,row.event],[1,0xe6]);
  const join=dialogue(rom,scriptEntry(rom,row.type,row.event),state,Array(20).fill(0));
  assert.equal(join.end,'finished');
  assert.equal(join.steps.find(s=>s.member!=null).member,0xeb);
  for(const step of join.steps) applyStep(step,state,flags);
  assert.deepEqual([state[0],state[13]],[11,4]);
  function at(map,y){
    const cells=drawTiles(commands(rom,map.address),state,rom);
    return exits(map,cells).find(e=>e.x===32 && e.y===y).entry;
  }
  const door=at(hall,42);
  assert.deepEqual([door.type,door.arg,door.target],[6,0x4d,0x634c]);
  const event=at(maps.find(m=>m.address===door.target),11);
  assert.deepEqual([event.type,event.arg],[0,0x42]);
  const run=answers=>dialogue(rom,scriptEntry(rom,event.type,event.arg),state,answers);
  assert.equal(run([]).end,'choice');
  assert.ok(!run([1]).steps.some(s=>s.id===0 || s.op===0x3e));
  assert.equal(run([0]).end,'battle');
  const result=run([0,0]);
  assert.deepEqual(result.steps.find(s=>s.pc===0x680f).writes,[[0xc354,255]]);
  assert.equal(result.end,'finished');
  assert.deepEqual(result.steps.filter(s=>s.id===0 || s.op===9 || s.op===0x3e)
    .map(s=>[s.bank,s.pc,s.op,s.after??s.returned??s.includeFifth]),[
      [11,0x6810,0x14,0],[11,0x686e,9,true],[11,0x6886,0x3e,false]
    ]);

  // Replay the same branch in order, including the intermediate placements
  // during the battle script. Only the last pair remains after it returns.
  const room=maps.find(m=>m.address===door.target);
  const speakers=()=>evaluate(room.rows,state,flags)
    .filter(r=>r.slot && r.type===1 && r.event===0xe7).map(r=>r.number);
  assert.deepEqual(speakers(),[]);
  const changes=[];
  for(const step of result.steps){
    applyStep(step,state,flags);
    if(step.after!=null && [0,13].includes(step.id))
      changes.push([step.pc,state[0],state[13],speakers()]);
  }
  assert.deepEqual(changes,[
    [0x6810,0,4,[]],[0x6813,0,7,[1]],[0x6874,0,8,[2]],[0x6891,0,9,[3,4]]
  ]);
  const passage=()=>evaluate(hall.rows,state,flags)
    .filter(r=>r.slot && (r.number===6 || r.number===11)).map(r=>r.number);
  assert.deepEqual(passage(),[11]);
  const after=dialogue(rom,scriptEntry(rom,1,0xe7),state,[]);
  assert.equal(after.end,'finished');
  assert.deepEqual(after.steps.filter(s=>s.after!=null).map(s=>[s.bank,s.pc,s.id,s.after]),
    [[10,0x73f9,13,10]]);
  for(const step of after.steps) applyStep(step,state,flags);
  assert.deepEqual([state[0],state[13],passage()],[0,10,[6]]);
});

test('Local return route 06:C4 to 06:AF meets the 00:04 direction switch before 06:AB',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file), maps=inventory(rom.subarray(0x1c000,0x20000));
  const state=new Uint8Array(32);
  state[0]=11;
  state[13]=4;
  function check(address,x,y,type,arg,target){
    const map=maps.find(m=>m.address===address);
    const cells=drawTiles(commands(rom,address),state,rom);
    const {entry}=exits(map,cells).find(e=>e.x===x && e.y===y);
    assert.deepEqual([entry.type,entry.arg,entry.target],[type,arg,target]);
  }
  check(0x6233,32,52,6,0xc4,0x61fe);
  check(0x61fe,33,37,6,0xaf,0x6097);
  check(0x6097,32,6,0,4);
  check(0x6097,32,58,0,4);
  check(0x6097,32,63,6,0xab,0x6010);
  const entry=scriptEntry(rom,0,4);
  for(let n=0;n<16;n++){
    state[15]=n;
    const {steps,end}=dialogue(rom,entry,state);
    assert.equal(end,'finished');
    const moves=steps.flatMap(s=>s.events??[]).filter(e=>e.type===0xf0 && e.arg<4);
    assert.deepEqual(moves.map(e=>e.arg),[n===5 || n===15?0:1]);
    assert.equal(steps.find(s=>s.id===15 && s.after!=null).after,n===4?15:n===5?3:n===15?5:4);
    assert.ok(!steps.some(s=>s.id===0 && s.after!=null));
  }
});

test('Local Door and Teleport scripts retain Goddess and select consecutive transfer records',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file);
  for(let i=0;i<16;i++){
    const state=new Uint8Array(32), flags=new Uint8Array(flagCount);
    state.set([3,4,14,15],12);
    state[0]=11;
    const result=dialogue(rom,scriptEntry(rom,0,0x60+i),state,[]);
    assert.equal(result.end,'finished');
    const events=transfers(rom,result.steps,state,flags);
    assert.deepEqual(events.map(({event:e})=>[e.type,e.arg,e.destination]),[[14,16+i,0x6fc0+4*i]]);
    for(const step of result.steps) applyStep(step,state,flags);
    assert.deepEqual([state[0],state[13]],[11,4]);
  }
});

test('Item and window operands stop at the bank boundary and reject unknown forms',()=>{
  const rom=new Uint8Array(0xc000);
  for(const bytes of [[0x1c],[0x22],[0x22,255],[0x32]]){
    const pc=0x8000-bytes.length;
    rom.set(bytes,pc);
    assert.equal(dialogue(rom,{bank:1,pc},[]).end,'boundary');
  }
  for(const op of [0x1c,0x22,0x32]){
    rom.set([op,1,0],start.pc);
    assert.equal(dialogue(rom,start,[]).end,'unsupported');
  }
  rom.set([0x22,0,0],start.pc);
  assert.deepEqual(dialogueBlocks(dialogue(rom,start,[]).steps),['〔アイテム名 C71D〕']);
});

test('Dialogue entries cannot read script bytes as pointers or jump into the table',()=>{
  const rom=new Uint8Array(0x30000);
  rom.set([0x04,0x40,0x02,0x40,0x10,0x40],0x2c000);
  assert.equal(scriptEntry(rom,0,0).kind,'script');
  assert.equal(scriptEntry(rom,0,1).kind,'invalid');
  assert.equal(scriptEntry(rom,0,2).kind,'invalid');
  assert.equal(scriptEntry(rom.subarray(0,0x2c004),0,0).kind,'invalid');
  rom[0x2c000]=5;
  assert.equal(scriptEntry(rom,0,0).kind,'invalid');
});

test('Rev 0: 00:C4 overlaps the call to 01:7B inside 00:01',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file);
  for(const [bank,count,final] of [[11,174,0x680b],[10,273,0x7fda]]){
    const base=bank*0x4000;
    assert.equal(rom.readUInt16LE(base),0x4000+2*count);
    let prev=0;
    for(let i=0;i<count;i++){
      const pc=rom.readUInt16LE(base+i*2);
      assert.ok(pc>prev);
      prev=pc;
    }
    assert.equal(prev,final);
  }
  const entries=[];
  for(let id=0;id<1024;id++){
    if(scriptEntry(rom,id>>8,id&255).kind==='script')entries.push(id);
  }
  assert.equal(entries.length,446);
  assert.equal(scriptEntry(rom,0,0xad).pc,0x680b);
  assert.equal(scriptEntry(rom,2,0x10).pc,0x7fda);
  for(const id of [0xae,0xc4,0x211,0x300])assert.equal(scriptEntry(rom,id>>8,id&255).kind,'invalid');
  const {steps}=dialogue(rom,scriptEntry(rom,0,1),new Uint8Array(32));
  const call=steps.find(s=>s.bank===11 && s.pc===0x4187);
  assert.deepEqual([call.op,call.type,call.event],[0x19,1,0x7b]);
  assert.equal(rom.readUInt16LE(0x2c000+2*0xc4),0x7b01);
  for(const map of inventory(rom.subarray(0x1c000,0x20000),{include0E:true})){
    for(const row of [...map.rows,...map.entries]){
      if(row.type<=3)assert.notEqual(scriptEntry(rom,row.type,row.arg??row.event).kind,'invalid');
    }
  }
});
