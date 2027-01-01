import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inventory, evaluate, openRom, transfers, exits, attributeExits, inspectCell} from '../docs/viewer/maps.mjs';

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
  assert.deepEqual(points,[[0,0,1,1]]);
  rom[0x10030]=128;
  points.length=0;
  drawSprite({fillRect:(...args)=>points.push(args)},rom,spriteParts(rom,row,1),0,0);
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

test('Ordinary transfers replace C316, 06 FF reads it without overwriting it',()=>{
  const rom=new Uint8Array(8*0x4000);
  rom.set([0x10,0x48,0x83,0x85,0x20,0x48,0,0],7*0x4000);
  const go={type:5,destination:0x4000}, back={type:6,arg:255,saved:true};
  const run=(events,direction)=>transfers(rom,[{events}],[],[],{player:{address:0x4800,x:7,y:63,direction}});
  for (let i=0;i<4;i++) {
    const [a,b,c]=run([go,back,back],i);
    assert.deepEqual(a.saved,[0,0x48,7|((i^1)<<6),0xc0]);
    for (const r of [b,c]) assert.deepEqual([r.address,r.x,r.y,r.direction],[0x4800,7,0,i^1]);
  }
  const [,second,last]=run([go,{type:6,destination:0x4004},back],0);
  assert.deepEqual(second.saved,[0x10,0x48,0xc3,6]);
  assert.equal(last.address,0x4810);
  assert.equal(run([{type:0xf1},go,back],0).at(-1).address,undefined);
});

import {commands,drawTiles} from '../docs/viewer/terrain.mjs';
test('Ground scan counts non-transfer entries and preserves the layer bit',()=>{
  const map={entries:[{}, {saved:true}], tileCount:2};
  const links=exits(map,[2,5,3,36,4]);
  assert.deepEqual(links.map(l=>[l.x,l.layer,l.entry]),[[2,0,{}],[3,32,{saved:true}],[4,0,undefined]]);
});

test('Local tile links to all six dialogue returns',{skip:!existsSync('w/roms/SaGa2.gb')},()=>{
  const rom=readFileSync('w/roms/SaGa2.gb');
  const maps=inventory(rom.subarray(7*16384,8*16384));
  for (const v of [0,15]) {
    const state=new Uint8Array(32).fill(v);
    const links=maps.flatMap(m=>exits(m,drawTiles(commands(rom,m.address),state,rom))
      .map(link=>({...link,source:m.address})));
    assert.deepEqual([links.length,links.filter(l=>l.entry?.target).length,
      links.filter(l=>l.entry?.saved).length,links.filter(l=>!l.entry).length],
      v ? [792,589,39,0] : [798,592,39,3]);
    const six=links.filter(l=>l.entry?.target>=0x4f5a && l.entry.target<0x4fc6);
    assert.deepEqual(six.map(l=>l.entry.target),[0x4f6c,0x4f7e,0x4f90,0x4f5a,0x4fa2,0x4fb4]);
    for (const {source,x,y,entry} of six) {
      assert.equal(source,0x4f3b);
      const player={address:source,x,y,direction:1};
      const [,back]=transfers(rom,[{events:[entry,{type:6,arg:255,saved:true}]}],state,[],{player});
      assert.deepEqual([back.address,back.x,back.y,back.direction],[source,x,y+1,0]);
    }
  }
});

import {terrainBranch} from '../docs/viewer/dialogue.mjs';
test('00:57 selects the matching entry table for both variants of shared terrain',{skip:!existsSync('w/roms/SaGa2.gb')},()=>{
  const rom=readFileSync('w/roms/SaGa2.gb');
  const maps=inventory(rom.subarray(7*16384,8*16384));
  const lookup=address=>maps.find(m=>m.address===address);
  const ground=(map,state)=>exits(map,drawTiles(commands(rom,map.address),state,rom));
  const source=lookup(0x5321);
  for (let v=0;v<16;v++) {
    const state=new Uint8Array(32);
    state[6]=v;
    const {x,y,entry}=ground(source,state)[6];
    assert.deepEqual([x,y,entry.type,entry.arg],[32,63,0,0x57]);
    const {check,call,event}=terrainBranch(rom,entry,state);
    assert.deepEqual([check.bank,check.pc,check.id,call.pc],[11,0x5615,6,v<3?0x5618:0x561c]);
    assert.equal(event.target,v<3?0x52fb:0x5444);
    const target=lookup(event.target), links=ground(target,state);
    assert.deepEqual(links.map(l=>l.entry),target.entries);
    assert.equal(ground(lookup(0x5444),state).filter(l=>!l.entry).length,v<3?3:0);
  }
  const entry=source.entries[6];
  rom[0x2d61f]=0x16;
  assert.equal(terrainBranch(rom,entry,new Uint8Array(32)),undefined);
});

test('Attribute links exclude numbered cells and E0–FF, preserving repeated indices',()=>{
  const rom=new Uint8Array(0x20000);
  rom.set([0xbf,0xc0,0xdf,0xc1,0xe0,0xff],0x1f000);
  const map={tileCount:1,entries:[{target:1}]};
  const links=attributeExits(map,[0,1,33,2,3,4,5],rom,0);
  assert.deepEqual(links.map(l=>[l.x,l.index,l.layer,l.entry?.target]),
    [[1,0,0,1],[2,0,32,1],[3,31,0,undefined]]);
});

test('Local attribute table lookup and five transfer cells on 54F7',{skip:!existsSync('w/roms/SaGa2.gb')},()=>{
  const rom=readFileSync('w/roms/SaGa2.gb');
  const maps=inventory(rom.subarray(7*16384,8*16384));
  for (const v of [0,15]) {
    const state=new Uint8Array(32).fill(v);
    const groups=maps.map(m=>{
      const t=commands(rom,m.address);
      const links=attributeExits(m,drawTiles(t,state,rom),rom,t.set);
      if (m.address===0x54f7) {
        assert.deepEqual(links.map(l=>[l.x,l.y]),[[10,9],[45,10],[14,13],[4,14],[28,14]]);
        for (const l of links) assert.deepEqual([l.attribute,l.index,l.entry.arg,l.entry.target],[0xc0,0,0x4e,0x54a2]);
      }
      return links;
    });
    const all=groups.flat();
    assert.equal(groups.filter(g=>g.length).length,44);
    assert.ok(all.every(l=>l.entry));
    assert.deepEqual([all.length,all.filter(l=>l.entry.target).length,all.filter(l=>l.entry.saved).length],[3223,9,110]);
  }
});

test('Standing and facing select different attribute ranges, with NPC and numbered precedence',()=>{
  const rom=new Uint8Array(0x20000), map={tileCount:1,entries:[{type:5,arg:78}]};
  rom.set([0xbf,0xc0,0xdf,0xe0,0xe0,0xff],0x1f000);
  const read=(x,rows=[])=>inspectCell(map,[0,1,2,3,36,5],rom,0,rows,x,0);
  assert.equal(read(0).alternate,true);
  assert.deepEqual(read(0).forced,{direction:3,speed:8});
  assert.equal(read(1).forced,null);
  rom[0x1f003]=0x85;
  assert.equal(read(3).forced,null);
  assert.equal(read(1).alternate,false);
  assert.equal(read(1).foot.entry,map.entries[0]);
  assert.equal(read(2).foot.index,31);
  assert.equal(read(2).front.kind,'none');
  assert.equal(read(3).front.kind,'numbered');
  assert.equal(read(3).foot.index,0);
  assert.equal(read(4).foot,null);
  assert.equal(read(4).front.entry,map.entries[0]);
  assert.equal(read(5).front.index,31);
  assert.deepEqual(read(3,[{x:3,y:0,slot:1,number:2}]).front,{kind:'npc',number:2});
});

test('Japanese Rev 0 initial terrain attributes never reach the forward A threshold',{skip:!existsSync('w/roms/SaGa2.gb')},()=>{
  const rom=readFileSync('w/roms/SaGa2.gb');
  const attrs=rom.subarray(0x1f000,0x1f800);
  assert.equal(attrs.length,64*32);
  assert.equal(Math.max(...attrs),0xc6);
});

test('Local 05:D7 fixed predecessors and state-06 terrain branches',{skip:!existsSync('w/roms/SaGa2.gb')},()=>{
  const rom=readFileSync('w/roms/SaGa2.gb');
  const maps=inventory(rom.subarray(0x1c000,0x20000));
  // Overestimate fixed edges by including entries even without a walkable cell.
  const group=new Set([0x5458]);
  for(const target of group){
    for(const m of maps) if(m.entries.some(e=>e.target===target)) group.add(m.address);
  }
  assert.deepEqual([...group].sort((a,b)=>a-b),[0x5444,0x5458,0x5463,0x547f,0x54a2,0x54f7]);
  for(let v=0;v<16;v++){
    const state=new Uint8Array(32);
    state[6]=v;
    const incoming=[];
    for(const m of maps){
      if(group.has(m.address)) continue;
      for(const e of m.entries){
        const target=terrainBranch(rom,e,state)?.event.target;
        if(group.has(target)) incoming.push([m.address,e.type,e.arg,target]);
      }
    }
    assert.deepEqual(incoming,v<3?[]:[[0x5321,0,0x57,0x5444]]);
  }
});

test('Local viewer: all 537 observed table references resolve to searchable placements',
  {skip:!existsSync('w/roms/SaGa2.gb')},()=>{
  const rom=readFileSync('w/roms/SaGa2.gb');
  const maps=inventory(rom.subarray(0x1c000,0x20000),{include0E:true});
  assert.equal(maps.length,219);
  const refs=new Map(maps.flatMap(m=>m.refs.map(ref=>[ref,m])));
  assert.equal(refs.size,537);
  const state=new Uint8Array(32), bits=new Uint8Array(256);
  for(const [type,base,count] of [[5,0x4000,256],[6,0x4400,255],[14,0x6f80,32]]){
    for(let arg=0;arg<count;arg++){
      if(type===14 && arg>=10 && arg<16) continue;
      const ref=[type,arg].map(n=>n.toString(16).toUpperCase().padStart(2,'0')).join(':');
      const map=refs.get(ref);
      const [move]=transfers(rom,[{events:[{type,arg,destination:base+4*arg}]}],state,bits);
      assert.equal(move.address,map.address,ref);
      assert.deepEqual(move.occupants,evaluate(map.rows,state,bits).filter(r=>r.slot),ref);
      if(type===14) assert.equal(drawTiles(commands(rom,map.address),state,rom).length,4096);
    }
  }
  assert.equal(refs.get('0E:07'),refs.get('0E:08'));
  assert.equal(refs.has('06:FF'),false);
  for(const arg of [10,15,32]){
    assert.equal(refs.has('0E:'+arg.toString(16).toUpperCase().padStart(2,'0')),false);
    const [move]=transfers(rom,[{events:[{type:14,arg,destination:0x6f80+4*arg}]}],state,bits);
    assert.equal(move.address,undefined);
  }
});

test('Map image lists distinguish disabled, empty, terminated and full slots',()=>{
  const bank=new Uint8Array(16384);
  for(let i=0;i<511;i++)bank[4*i+1]=0x50;
  for(const count of [-1,0,1,2,3,4,5,6]){
    const ids=Array.from({length:Math.max(0,count)},(_,i)=>i+1);
    bank.set([0,0,0,count<0?0:128,0,...ids,...(count<6?[255]:[]),128,0,1,2,3,16,255],4096);
    const [map]=inventory(bank);
    assert.deepEqual(map.images,ids);
    assert.equal(map.imageAddress,count<0?null:0x5005);
    assert.equal(map.rows[0]?.pc,count<0?undefined:0x5005+Math.min(6,count+1));
  }
});
