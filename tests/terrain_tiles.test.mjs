import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {loadTerrainTiles,scrollTerrainRow} from '../docs/reference/field.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';
import {importProject} from '../docs/reference/project.mjs';
import {nativeTerrainTiles} from './talk-helper.mjs';

const rom='w/roms/SaGa2.gb',wasm='w/build/opening_trace.wasm';
test('Rev 0: replay every terrain set through 00:1F55',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  const {files}=project;
  const gb=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(project.assemble(),gb.image());
  assert.ok(gb.boot());
  const ram=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  const video=memory.subarray(gb.video_ram(),gb.video_ram()+8192);
  for(let f=1;f<12802;f++)assert.ok(gb.frame(openingButtons(f,12908)));
  gb.begin_frame(openingButtons(12802));
  function until(target){
    const transfers=[];
    for(let i=0;i<300000;i++){
      const pc=gb.step();
      if(pc===target)return transfers;
      if(pc<0)gb.begin_frame(0);
      if(pc===0x1f93)transfers.push([gb.rom_bank(),gb.source_address(),gb.destination(),gb.byte_count()>>8]);
    }
    assert.fail('Unreached PC '+target.toString(16));
  }
  until(0x1b0a);
  const seed=memory.slice(),sets=new Map(),requests=[],expected=[];
  for(const id of project.ids)sets.set(files.get('maps/'+id+'.json').terrain.set,id);
  assert.equal(sets.size,63);
  for(const [set,id] of sets){
    memory.set(seed);
    ram[0x450]=set;
    video.fill(0xee,0x1000,0x1800);
    const transfers=until(0x1fa3);
    const list=files.get('banks/07.bin').subarray(0x3800+32*set,0x3820+32*set);
    assert.deepEqual(transfers,Array.from(list,(x,i)=>[2,0x4000+x*64,0x9000+i*64,64]));
    const v=new Uint8Array(8192);
    assert.ok(loadTerrainTiles(files,id,v));
    assert.deepEqual(v.slice(0x1000,0x1800),video.slice(0x1000,0x1800));
    requests.push(Buffer.of(set,0));
    expected.push(Buffer.of(0),video.slice(0x1000,0x1800));
  }
  assert.deepEqual(nativeTerrainTiles(t,files,requests),Buffer.concat(expected));
});

test('Terrain boundaries, row rotation and wrap',t=>{
  const bank=new Uint8Array(16384),lists=new Uint8Array(16384),v=new Uint8Array(8192).fill(222);
  const terrain={set:63};
  const files=new Map([['maps/test.json',{terrain}],['banks/07.bin',lists],['banks/02.bin',bank]]);
  lists[16383]=255;
  bank.set([128,1],16320);
  bank[16336]=1;
  assert.ok(loadTerrainTiles(files,'test',v));
  assert.equal(v[0xfff],222);
  assert.equal(v[0x1800],222);
  assert.equal(v[0x17c0],128);
  let cursor=0;
  const speeds=[0,1,...Array(15).fill(2)];
  for(const speed of speeds)cursor=scrollTerrainRow(v,cursor,speed);
  assert.equal(cursor,0);
  assert.deepEqual([...v.slice(0x17c0,0x17c2)],[192,0]);
  assert.equal(v[0x17d1],128);
  assert.deepEqual(nativeTerrainTiles(t,files,[Buffer.of(63,speeds.length,...speeds)]),
    Buffer.concat([Buffer.of(cursor),v.slice(0x1000,0x1800)]));
  for(const set of [64,-1,1.5,undefined]){
    terrain.set=set;
    assert.equal(loadTerrainTiles(files,'test',v),false);
  }
});
