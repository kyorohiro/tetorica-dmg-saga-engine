import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ferry} from '../docs/engine/ferry.mjs';
import {parseProject} from '../docs/engine/project.mjs';
import {input,start} from '../docs/engine/field.mjs';
import {createFerry} from '../docs/engine/wasm.mjs';
import {renderer} from '../docs/engine/draw.mjs';

test('replace maps, actors, dialogue and branches in the running WASM',async()=>{
  const wasm=await createFerry(readFileSync('docs/engine/ferry.wasm'));
  const next=structuredClone(ferry);
  next.maps={cape:next.maps.cape,river:next.maps.river};
  next.maps.river.rows[0]='................';
  next.maps.river.npc={name:'案内人',x:4,y:4,script:'guide'};
  next.start.x=4;
  next.scripts.guide=[['IF','report',4],['SET','report'],['SAY','ぱんだ！'],['END'],
    ['WARP','cape',3,5],['END']];
  const world=parseProject(JSON.stringify(next));
  wasm.configure(world);
  const s=start(world),draw=renderer(world);
  for(const key of ['action','action','pause','action','step','step','step']){
    input(world,s,key);
    wasm.send(key);
    assert.ok(wasm.check(s));
    const v=draw(s),actual=wasm.frame().video;
    assert.deepEqual(actual.vram,v.vram);
    assert.deepEqual(actual.oam,v.oam);
  }
  assert.equal(s.map,'cape');
  assert.equal(s.x,3);
  wasm.configure(ferry);
  assert.ok(wasm.check(start(ferry)));
});

test('reject broken references, invalid text, terrain and nonterminating scripts',()=>{
  for(const change of [
    w=>w.start.x=999, w=>w.start.y=4, w=>w.maps.cape.exit='missing',
    w=>w.maps.river.npc.script='constructor', w=>w.maps.river.rows[0]='T',
    w=>w.maps.river.rows[0]='..............LL',
    w=>w.scripts.guard[0][2]=0, w=>w.scripts.guard[0][2]=11,
    w=>w.scripts.guard.pop(), w=>w.scripts.guard[1][1]='漢字',
    w=>w.scripts.guard[1][1]='あ'.repeat(18), w=>w.scripts.guard[1][1]='',
    w=>w.scripts.west[0][1]='missing', w=>w.scripts.guard[2]=['GIVE','light'],
    w=>w.scripts.guard[2]=['END',1], w=>w.scripts.guard[2]=['UNKNOWN'],
  ]){
    const copy=structuredClone(ferry);
    change(copy);
    assert.throws(()=>parseProject(JSON.stringify(copy)),String(change));
  }
});
