import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {assignNpcSprites} from '../docs/reference/field.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';
import {nativeSprites} from './talk-helper.mjs';

function result(r,rows){
  return [r[0x47f],...Array.from({length:16},(_,i)=>r[0x607+i*16]),rows.length,
    ...rows.flatMap(({slot,offset,x,y})=>[slot,offset,x,y])];
}

test('NPC drawing keeps stale offsets, skips inactive slots and saturates after nine actors',t=>{
  const r=new Uint8Array(8192);
  r[0x42c]=26;r[0x42d]=16;
  for(let i=0;i<16;i++)r.set([26,0,16,0],0x600+16*i);
  r.set([36|64,255,24,1],0x600);
  r[0x610]=128|26;
  const first=r.slice(),a=assignNpcSprites(r);
  assert.deepEqual(a[0],{slot:0,offset:16,x:159,y:145});
  assert.equal(a.length,15);
  assert.deepEqual(a.map(s=>s.offset),[16,32,48,64,80,96,112,128,144,160,160,160,160,160,160]);
  const expected=result(r,a);
  r[0x42c]--;
  const second=r.slice(),b=assignNpcSprites(r);
  assert.equal(r[0x607],16);
  assert.equal(b[0].slot,2);
  assert.equal(b[0].offset,16);
  assert.deepEqual(nativeSprites(t,[first,second]),Buffer.from([...expected,...result(r,b)]));
});

const rom='w/roms/SaGa2.gb',wasm='w/build/opening_trace.wasm';
test('Rev 0: compare slot writes and sprite call coordinates across the viewport edges',
  {skip:!existsSync(rom)||!existsSync(wasm)},t=>{
  const gb=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(readFileSync(rom),gb.image());
  assert.ok(gb.boot());
  for(let f=1;f<12908;f++)assert.ok(gb.frame(openingButtons(f)));
  gb.begin_frame(openingButtons(12908));
  while(true){
    const pc=gb.step();
    assert.ok(pc>=0);
    if(pc===0x344b)break;
  }
  const saved=memory.slice(),r=new Uint8Array(memory.buffer,gb.work_ram(),8192);
  const inputs=[],expected=[];
  for(let y=-1;y<=9;y++)for(let x=-1;x<=11;x++){
    memory.set(saved);
    for(let i=0;i<16;i++){
      const p=0x600+i*16;
      r.set([r[0x42c]+(i?i%10:x),255,r[0x42d]+(i?i%8:y),1,0,0,0,0xee],p);
    }
    const model=r.slice();
    inputs.push(model.slice());
    const rows=assignNpcSprites(model),actual=[],calls=[];
    while(true){
      const pc=gb.step();
      assert.ok(pc>=0);
      if(pc===0x35dc)break;
      if(pc===0x349a){
        const p=gb.source_address()-0xc008,bc=gb.byte_count();
        actual.push({slot:(p-0x600)/16,offset:r[p+7],x:bc&255,y:bc>>8});
      }
      if(pc===0x2a5d)calls.push(gb.source_address()-0xc000);
    }
    assert.deepEqual(actual,rows);
    assert.deepEqual(calls,rows.filter(s=>s.offset<160).map(s=>s.offset));
    assert.deepEqual(result(r,actual),result(model,rows));
    expected.push(...result(r,actual));
  }
  assert.deepEqual(nativeSprites(t,inputs),Buffer.from(expected));
});
