import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inventory, evaluate, openRom} from '../docs/viewer/maps.mjs';

test('Reject wrong size and wrong revision before reading addresses', async () => {
  await assert.rejects(openRom(new Blob([])), /256 KiB/);
  await assert.rejects(openRom(new Blob([new Uint8Array(262144)])), /Rev 0/);
});

test('Shared map, optional bytes, masked coordinates and event, bit condition', () => {
  const bank = new Uint8Array(16384);
  for (let i=0; i<511; i++) bank[i*4+1] = 0x50;
  bank.set([0,0,0,192,0,0,1,0,0,255,128,7,65,130,9,242,255],4096);
  const [map] = inventory(bank);
  assert.equal(map.refs.length,511);
  assert.deepEqual(map.rows,[{number:1, pc:0x500a, fixed:true, imageSlot:7, image:63, direction:1, pose:2, x:1, y:2, type:2, event:9, condition:{bit:7}}]);
  assert.equal(evaluate(map.rows,[],[])[0].slot,1);
  assert.equal(evaluate(map.rows,[],{7:true})[0].reason,'条件外');
});

test('Conditional row affects the last available slot', () => {
  const rows = Array.from({length:17}, (_,i)=>({condition:{id:0,min:i?0:3,max:i?15:4}}));
  for (const value of [2,3,4,5]) {
    const result = evaluate(rows,[value],[]);
    assert.equal(result[16].slot, [3,4].includes(value) ? undefined : 16);
  }
});

import {existsSync, readFileSync} from 'node:fs';
import {spriteParts, drawSprite, walkState} from '../docs/viewer/sprites.mjs';

test('Map slot 1 resolves a bank 04 image and flips its nontransparent pixel', () => {
  const bank = new Uint8Array(16384);
  for (let i=0; i<511; i++) bank[i*4+1] = 0x50;
  bank.set([0,0,0,128,0,64,255,0,15,192,64,0,16,255],4096);
  const [row] = inventory(bank)[0].rows;
  assert.equal(row.image,64);
  const rom = new Uint8Array(262144);
  rom.set([0,0,1,0,2,3,32,0],0x4000+128+96);
  rom[0x10020] = 128;
  const parts = spriteParts(rom,row);
  assert.equal(parts[0].offset,0x10020);
  const points = [];
  drawSprite({fillRect:(...args)=>points.push(args)},rom,parts,0,0);
  assert.deepEqual(points,[[8,0,1,1]]);
});

const file = 'w/roms/SaGa2.gb';
test('Local map image references and four-tile frames', {skip:!existsSync(file)}, () => {
  const rom = readFileSync(file);
  const rows = inventory(rom.subarray(7*16384,8*16384)).flatMap(m=>m.rows);
  assert.equal(rows.length,642);
  assert.equal(rows.filter(r=>r.fixed).length,519);
  assert.deepEqual(rows.filter(r=>r.image==null).map(r=>r.pc),[0x48ce]);
  assert.equal(rows.filter(r=>r.imageSlot===7 && r.image===63).length,218);
  for (const row of rows) {
    const parts = spriteParts(rom,row,0).concat(spriteParts(rom,row,1));
    assert.equal(parts.length,row.imageSlot ? 8 : 0);
    for (const part of parts) {
      assert.ok(part.tile<16 && part.offset>=0xc000 && part.offset+16<=0x14000);
      assert.ok(part.dx>=0 && part.dx<=9 && part.dy>=0 && part.dy<=9);
    }
  }
});

test('One-cell moves finish after signed offsets reach 16, independently of OAM phase',()=>{
  const row = {x:10,y:20};
  for (const [dir,[vx,vy]] of [[0,1],[0,-1],[-1,0],[1,0]].entries()) {
    for (let i=0;i<=16;i++) {
      const state = walkState(row,dir,i,15);
      assert.deepEqual(state,{...row,dx:vx*i,dy:vy*i,frame:0});
    }
    assert.deepEqual(walkState(row,dir,17,16),{x:10+vx,y:20+vy,dx:0,dy:0,frame:1});
    assert.equal(walkState(row,dir,3,32).frame,0);
  }
});
