import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {loadNpcTiles,loadSharedTiles} from '../docs/reference/field.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';
import {importProject} from '../docs/reference/project.mjs';
import {nativeNpcTiles} from './talk-helper.mjs';

function packet(images,shared=false){
  const args=Buffer.alloc(8);
  args[0]=+shared;
  args[1]=images.length;
  args.set(images.slice(0,6),2);
  return args;
}

test('NPC slots preserve unlisted tiles, cross banks and reject malformed lists atomically',t=>{
  const banks=Uint8Array.from({length:32768},(_,i)=>i>>8);
  const files=new Map([['banks/03.bin',banks.subarray(0,16384)],['banks/04.bin',banks.subarray(16384)]]);
  const input=[],expected=[];
  for(const images of [[],[63,64,127,0,64,1],[1,128],[1,2,3,4,5,6,7]]){
    files.set('maps/test.json',{images});
    const v=new Uint8Array(2048).fill(222),valid=images.length<=6&&!images.includes(128);
    input.push(packet(images,true),v.slice());
    assert.ok(loadSharedTiles(files,v));
    assert.equal(loadNpcTiles(files,'test',v),valid);
    const ref=new Uint8Array(2048).fill(222);
    ref.fill(63,1792);
    if(valid)images.forEach((image,i)=>ref.fill(image,256*(i+1),256*(i+2)));
    assert.deepEqual(v,ref);
    expected.push(Buffer.of(+valid),ref);
  }
  assert.deepEqual(nativeNpcTiles(t,files,input),Buffer.concat(expected));
});

const rom='w/roms/SaGa2.gb',wasm='w/build/opening_trace.wasm';
test('Rev 0: replay every enabled map image list through 00:363F',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  const {files}=project;
  const gb=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(project.assemble(),gb.image());
  assert.ok(gb.boot());
  const ram=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  const video=memory.subarray(gb.video_ram(),gb.video_ram()+2048);
  for(let f=1;f<13213;f++)assert.ok(gb.frame(f>=13200?(f<13205?2:0):openingButtons(f,12908,8)));
  gb.begin_frame(0);
  function until(target){
    const transfers=[];
    for(let i=0;i<300000;i++){
      const pc=gb.step();
      if(pc===target)return transfers;
      if(pc<0)gb.begin_frame(0);
      if(pc===0x366f)transfers.push([gb.rom_bank(),gb.source_address(),gb.destination(),gb.byte_count()]);
    }
    assert.fail('Unreached PC '+target.toString(16));
  }
  until(0x31f9);
  const seed=memory.slice(),input=[],expected=[];
  let count=0,total=0;
  for(const id of project.ids){
    const {images,imageAddress}=files.get('maps/'+id+'.json');
    if(imageAddress==null)continue;
    memory.set(seed);
    ram[0x459]=imageAddress&255;
    ram[0x45a]=imageAddress>>8;
    video.fill(0xa5);
    const v=video.slice();
    input.push(packet(images),v.slice());
    assert.ok(loadNpcTiles(files,id,v));
    const actual=until(0x367a);
    assert.deepEqual(actual,images.map((image,i)=>[3+(image>>6),0x4000+(image&63)*256,0x8100+i*256,256]),id);
    assert.deepEqual(v,video,id);
    expected.push(Buffer.of(1),video.slice());
    count++;
    total+=actual.length;
  }
  t.diagnostic(count+' lists, '+total+' transfers');
  assert.deepEqual([count,total],[176,315]);
  assert.deepEqual(nativeNpcTiles(t,files,input),Buffer.concat(expected));
});
