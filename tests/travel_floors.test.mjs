import {bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline,inventory,exits,attributeExits,transfers,flagCount} from '../docs/viewer/maps.mjs';
import {commands,drawTiles} from '../docs/viewer/terrain.mjs';
import {dialogue} from '../docs/viewer/dialogue.mjs';
import {scriptEntry} from '../docs/viewer/movement.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false};

// Source, stair x/y, forward id, destination, arrival x/y, reverse id.
// The first one is a field event from 00:8C, the others are map entries.
const stairs=[
  [0x5ff9,32,28,0xb0,0x60a8,11,2,0xb1],
  [0x60a8,8,16,0xb4,0x60bf,21,14,0xb5],
  [0x60bf,25,1,0xb8,0x60d2,11,31,0xb9],
  [0x60d2,18,21,0xbc,0x60dd,17,24,0xbd],
  [0x60dd,15,8,0xc0,0x60f0,22,28,0xc1],
  [0x60f0,18,1,0xed,0x6103,20,9,0xee],
  [0x6103,8,1,0xef,0x6116,20,25,0xf0],
  [0x6116,8,1,0xf1,0x6129,31,18,0xf2],
  [0x6129,5,4,0xf3,0x6134,21,17,0xf4],
  [0x6134,21,9,0xf5,0x6147,24,30,0xf6],
  [0x6147,24,0,0xc3,0x615a,12,52,0xff],
];
function fixture(){
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  return rom;
}
test('Local: stairs from 00:8C through 06:C3 including the layer at 06:BC', {skip:!existsSync(file)},()=>{
  const rom=fixture();
  const maps=inventory(rom.subarray(0x1c000,0x20000),{include0E:true});
  const state=new Uint8Array(32),bits=new Uint8Array(flagCount);
  const links=new Map();
  for(const address of [0x5ff9,...stairs.map(s=>s[4])]){
    const map=maps.find(m=>m.address===address);
    const terrain=commands(rom,address);
    const cells=drawTiles(terrain,state,rom);
    if(address!==0x5ff9){
      assert.equal(terrain.ops.some(o=>o.op===10),false);
      assert.equal(map.entries.length,address===0x60a8?4:2);
      assert.deepEqual(attributeExits(map,cells,rom,terrain.set),[]);
    }
    const rows=exits(map,cells);
    assert.equal(rows.length,map.entries.length);
    links.set(address,rows);
  }
  function at(address,x,y,layer=0){
    return links.get(address).find(l=>l.x===x && l.y===y && l.layer===layer).entry;
  }
  const start=at(0x5ff9,32,28);
  assert.deepEqual([start.type,start.arg],[0,0x8c]);
  for(let n=0;n<16;n++){
    state[12]=n;
    const d=dialogue(rom,scriptEntry(rom,0,0x8c),state,[]);
    assert.equal(d.end,'finished');
    assert.deepEqual([d.steps[0].bank,d.steps[0].pc],[11,0x642d]);
    assert.deepEqual(transfers(rom,d.steps,state,bits).map(t=>[t.event.type,t.event.arg]),[[6,0xb0]]);
  }
  function check(entry,id,target,x,y,facing){
    assert.deepEqual([entry.type,entry.arg],[6,id]);
    const [t]=transfers(rom,[{events:[entry]}],state,bits);
    assert.deepEqual([t.address,t.x,t.y,t.direction],[target,x,y,facing]);
  }
  for(const [src,x,y,id,dst,u,v,back] of stairs){
    const first=id===0xb0;
    const forward=first ? dialogue(rom,scriptEntry(rom,0,0x8c),state,[]).steps[0].events[0]
      : at(src,x,y,id===0xbc?32:0);
    check(forward,id,dst,u,v,first?0:1);
    const reverse=at(dst,u,v+(first?-1:1));
    if(back===255) assert.ok(reverse.saved);
    else check(reverse,back,src,x,y+(first?-1:1),first?1:0);
  }
  check(at(0x60a8,14,15),0xb2,0x60a8,31,9,1);
  assert.ok(at(0x60a8,31,10).saved);
  check(at(0x615a,12,1),0xc5,0x5ff9,32,27,1);
});

test('Local SM83: the two 06:FF exits restore the last departure, including y=0',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=fixture(),ram=new Uint8Array(65536);
  const call=createCpu(a=>a<0x4000?rom[a]:a<0x8000?rom[a+(ram[0x2100]-1)*0x4000]:ram[a],(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },bootSP,0,0);
  function stand(address,x,y,dir){
    ram.set([address&255,address>>8],0xc2a5);
    ram.set([x-5,y-4,80,64],0xc42c);
    ram[0xc436]=dir;
  }
  function move(id){
    ram.set([id,6],0xc442);
    call(0x1bf0);
    return [ram[0xc2a5]+256*ram[0xc2a6],ram[0xc42c]+5,(ram[0xc42d]+4)&255,ram[0xc436]];
  }
  for(const [src,x,y,id,dst,u,v] of [
    [0x60a8,14,15,0xb2,0x60a8,31,9],
    stairs.at(-1)
  ]) for(let dir=0;dir<4;dir++){
    ram.fill(0);
    ram[0xff88]=ram[0x2100]=7;
    stand(src,x,y,dir);
    assert.deepEqual(move(id),[dst,u,v,1]);
    const saved=ram.slice(0xc316,0xc31a);
    stand(dst,u,v+1,0);
    assert.deepEqual(move(255),[src,x,y+1,dir^1]);
    assert.deepEqual(ram.slice(0xc316,0xc31a),saved);
  }
});
