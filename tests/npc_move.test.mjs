import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {drawNpcMove,requestNpcMove,beginNpcMove} from '../docs/reference/field.mjs';
import {importProject} from '../docs/reference/project.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';
import {nativeMoves} from './talk-helper.mjs';

const decisions=['excluded','busy','outside','occupied','blocked','layer','accepted'];
function compareMoves(t){
  const frames=[],expected=[];
  return {
    add(ram,slot,direction){
      frames.push(Buffer.from([slot,direction]),ram.slice());
      const p=0x600+16*slot;
      const result=requestNpcMove(ram,{slot,direction});
      expected.push(Buffer.from([decisions.indexOf(result)]),ram.slice(p,p+12));
      if(result==='accepted')assert.ok(beginNpcMove(ram,slot));
      expected.push(ram.slice(p,p+12),ram.slice(0x1000));
      return result;
    },
    check(){assert.deepEqual(nativeMoves(t,frames),Buffer.concat(expected));}
  };
}

test('NPC move: blocked requests preserve state, accepted steps transfer only bit 7',t=>{
  const batch=compareMoves(t);
  for(const direction of [0,1,2,3]){
    const r=new Uint8Array(8192),p=0x6f0,src=0x1820,dest=src+[64,-64,-1,1][direction];
    r[p]=32;r[p+2]=32;r[src]=0x95;r[dest]=0x45;r[0x505]=7;
    for(const [address,value,reason] of [[p,96,'excluded'],[p+1,255,'busy'],[p+3,1,'busy'],
      [p+4,1,'busy'],[dest,0xc5,'occupied'],[0x527,128,'blocked'],[0x527,3,'layer'],
      [p+(direction<2?2:0),[63,0,0,63][direction],'outside']]){
      const copy=r.slice();copy[address]=value;
      const before=copy.slice();
      assert.equal(batch.add(copy,15,direction),reason);
      assert.deepEqual(copy,before);
    }
    r[0x527]=1;
    assert.equal(batch.add(r,15,direction),'accepted');
    assert.deepEqual([r[src],r[dest],r[p+11]],[21,0xc5,2]);
    assert.equal(beginNpcMove(r,15),false);
  }
  batch.check();
});

const rom='w/roms/SaGa2.gb',wasm='w/build/opening_trace.wasm';
test('Rev 0 NPC move: check request and first pixel against the same opening frame',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  Object.assign(project.files.get('npc/4833.json')[0],{x:32,y:20});
  const gb=(await WebAssembly.instantiate(readFileSync(wasm))).instance.exports;
  gb._initialize();
  const image=project.assemble(),memory=new Uint8Array(gb.memory.buffer);
  memory.set(image,gb.image());
  assert.ok(gb.boot());
  for(let f=1;f<12911;f++)assert.ok(gb.frame(openingButtons(f,0)));
  const r=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192),saved=memory.slice();
  const table=project.files.get('banks/0F.bin'),batch=compareMoves(t);
  const sample=m=>[m[0x611],m[0x613],m[0x614],m[0x615],m[0x616],m[0x61b],
    m[0x181c],m[0x181d],m[0x181b],m[0x17dc],m[0x185c]];
  const cases=[];
  for(const mask of [0,1,2,3])for(let attr=0;attr<256;attr++){
    cases.push({mask,attr,direction:3,indirect:true});
  }
  for(const direction of [0,1,2,3])for(const condition of ['free','occupied','horizontal','vertical','pending','otherPlane']){
    cases.push({mask:2,attr:1,direction,condition});
  }
  for(const {mask,attr,direction,indirect,condition} of cases){
    memory.set(saved);
    r[0xa0]=3;
    r[0x61b]=mask;
    r[0xc1]=table.subarray(0,256).findIndex(v=>(v&3)===direction)-1;
    const dest=0x181c+[64,-64,-1,1][direction];
    r[dest]=indirect?0x45:0x12;
    r[0x505]=0x12;r[0x532]=attr;
    if(condition==='occupied')r[dest]|=128;
    if(condition==='horizontal')r[0x611]=255;
    if(condition==='vertical')r[0x613]=1;
    if(condition==='pending')r[0x614]=1;
    if(condition==='otherPlane')r[dest]|=32;
    const model=r.slice();
    const draw=drawNpcMove(model,table);
    assert.deepEqual(draw,{slot:1,direction});
    const requested=model.slice();
    const result=requestNpcMove(requested,draw);
    batch.add(model,1,direction);
    gb.begin_frame(0);
    let checked=false;
    for(let i=0;;i++){
      const pc=gb.step();
      if(pc<0)break;
      assert.ok(i<100000);
      if(pc===0x344b){
        assert.deepEqual(sample(requested),sample(r),'request '+[mask,attr,result]);
        checked=true;
      }
    }
    assert.ok(checked);
    // Existing walks and previously queued requests continue separately at 344B.
    if(result!=='busy')assert.deepEqual(sample(model),sample(r),'step '+[mask,attr,direction,condition,result]);
  }
  batch.check();
});
