import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {commands,drawTiles,executionLength,render} from '../docs/viewer/terrain.mjs';
import {inventory} from '../docs/viewer/maps.mjs';

const origin = {op:2,x:1,y:1};
const paint = ops => drawTiles({ops},new Uint8Array(32));

test('Packed coordinates, alternate tiles, conditional continuation',()=>{
  const rom = new Uint8Array(0x40000);
  rom.set([0x70,0x00, 0x20,0x41, 0x40,0xc3,0x41,2, 0xa1,0x23, 0x10,0x41,3, 0,0],0x20000);
  const map = commands(rom,0x4000);
  assert.equal(map.ops.length,5);
  const grid = paint(map.ops);
  assert.deepEqual([...grid.slice(65,68)],[1,2,1]);
  assert.equal(grid[129],2);
  for(const value of [1,2,3,4]) assert.equal(drawTiles(map,[0,value])[65],value===2||value===3?3:1);
});

test('Border, constrained fill, line continuation and short arc',()=>{
  const border = [origin,{op:3,x:3,y:3,first:1,second:2}];
  assert.deepEqual([...paint(border).slice(129,132)],[2,0,2]);
  const filled = paint([...border,{op:2,x:2,y:2},{op:8,x:7}]);
  assert.equal(filled[130],7);
  assert.equal(filled[0],0);
  const path = paint([origin,{op:6,x:3,y:1,first:1,second:2},{op:9,x:3,y:3,first:4,second:4}]);
  assert.equal(path[131],4);
  assert.equal(path[130],0);
  const rom = new Uint8Array(0x4000);
  rom.set([0,0x30],0x2670);
  rom.set([1,0,255],0x3000);
  const arc = drawTiles({ops:[origin,{op:5,x:2,y:1,first:9}]},[],rom);
  assert.equal(arc.filter(v=>v===9).length,4);
});

const path = 'w/roms/SaGa2.gb';
test('Local map command coverage at low and high state values',{skip:!existsSync(path)},()=>{
  const rom = readFileSync(path);
  const maps = inventory(rom.subarray(0x1c000,0x20000)).map(m=>commands(rom,m.address));
  assert.equal(maps.length,212);
  assert.equal(new Set(maps.map(m=>m.offset)).size,164);
  assert.equal(maps.filter(m=>m.ops.some(o=>o.op===10)).length,28);
  for (const m of maps) {
    assert.equal(m.ops[0].op,7);
    for(const value of [0,15]){
      const grid=drawTiles(m,new Uint8Array(32).fill(value),rom);
      assert.ok(grid.every(tile=>tile<64));
    }
  }
});

test('Step positions include variable-length operands and conditional termination',()=>{
  const rom = new Uint8Array(0x40000);
  rom.set([0x70,1, 0x20,0x41, 0x40,0xc3,0x41,2, 0xa1,0x23, 0x10,0x41,3, 0,0],0x20000);
  const t=commands(rom,0x4000);
  assert.deepEqual([...t.ops,t.end].map(i=>[i.pc-0x20000,i.size]),
    [[0,2],[2,2],[4,4],[8,2],[10,3],[13,2]]);
  for (const value of [1,2,3,4]) {
    const values=[0,value];
    const limit=executionLength(t,values);
    assert.equal(limit,value===1||value===4?4:6);
    assert.deepEqual(drawTiles(t,values,rom,limit),drawTiles(t,values,rom));
    assert.deepEqual(drawTiles(t,values,rom,0),new Uint8Array(4096));
    assert.equal(drawTiles(t,values,rom,1)[0],1);
    assert.equal(drawTiles(t,values,rom,3)[66],2);
  }
});

test('Background quadrants are row-major and field BGP maps color IDs to shades',()=>{
  const rom=new Uint8Array(0x40000);
  for(let q=0;q<4;q++) {
    for(let y=0;y<8;y++) {
      const p=0x8000+16*q+2*y;
      rom[p]=q&1 ? 255 : 0;
      rom[p+1]=q&2 ? 255 : 0;
    }
  }
  const data=new Uint8ClampedArray(4*1024*16);
  const ctx={createImageData:()=>({data}),putImageData(){}};
  render({getContext:()=>ctx},rom,{set:0},[0],0,true);
  assert.deepEqual([0,8,8192,8200].map(n=>data[4*n]),[85,255,170,0]);
});

test('Line ties advance along the major axis only, including continuations',()=>{
  const cells=paint([origin,{op:6,x:3,y:2,first:1,second:1},{op:9,x:2,y:4,first:1,second:1}]);
  assert.deepEqual([...cells.keys()].filter(i=>cells[i]),[65,66,131,195,258]);
});

test('Local first world northern opening after line rounding',{skip:!existsSync(path)},()=>{
  const rom=readFileSync(path);
  const cells=drawTiles(commands(rom,0x4807),new Uint8Array(32),rom);
  for (const [y,left,right] of [[19,44,46],[20,42,49],[21,40,52]]) {
    const at=x=>cells[64*y+x];
    assert.equal(at(left-1),0);
    assert.equal(at(right+1),0);
    for(let x=left;x<=right;x++) assert.equal(at(x),17);
  }
});
