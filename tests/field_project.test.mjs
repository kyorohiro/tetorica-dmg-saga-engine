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

const shore=parseProject(readFileSync('docs/engine/shore.json','utf8'));
test('JS and WASM follow both exits across three maps and two conversations',async()=>{
  const wasm=await createFerry(readFileSync('docs/engine/ferry.wasm'),shore);
  const s=start(shore),draw=renderer(shore);
  function go(key,n=1){
    for(let i=0;i<n;i++){
      input(shore,s,key);
      wasm.send(key);
      assert.ok(wasm.check(s));
      const actual=wasm.frame().video,expected=draw(s);
      assert.deepEqual(actual.vram,expected.vram);
      assert.deepEqual(actual.oam,expected.oam);
    }
  }
  go('action',3);
  go('right',2);
  go('up');
  assert.equal(s.y,5);
  go('action');
  assert.equal(s.event.speaker,'船乗り');
  go('action');
  go('right',8);
  assert.equal(s.map,'beach');
  assert.ok(draw(s).oam.slice(16).every(v=>v===0));
  go('right',23);
  go('up');
  go('action',2);
  assert.ok(s.flags.light);
  go('left',31);
  go('up');
  go('action');
  assert.equal(s.event.speaker,'船乗り');
  assert.equal(s.comparisons['river/7,4'].latest.branches[0].value,1);
  assert.deepEqual(s.visits,{river:2,beach:2,cape:1});
});

test('shared dialogue has separate actor histories, including slot six on map sixteen',async()=>{
  const w=structuredClone(shore);
  const m=w.maps.river;
  m.npcs=[1,3,4,5,6,7].map(x=>({x,y:4,name:'人'+x,script:'guard'}));
  for(let i=4;i<=16;i++) w.maps['town'+i]=m;
  w.start.map='town16';
  const world=parseProject(JSON.stringify(w));
  const wasm=await createFerry(readFileSync('docs/engine/ferry.wasm'),world);
  const s=start(world);
  for(const key of ['action','action','action','right','right','up','action']){
    input(world,s,key);
    wasm.send(key);
    assert.ok(wasm.check(s));
  }
  assert.equal(s.comparisons['town16/5,4'].first.branches[0].value,0);
  assert.equal(s.comparisons['town16/7,4'].first.branches[0].value,1);
  const oam=wasm.frame().video.oam;
  assert.ok(oam[39*4]);
  assert.deepEqual(oam,renderer(world)(s).oam);
});

test('reject conflicting actors, inaccessible destinations and unbound exits',()=>{
  for(const change of [
    w=>w.maps.river.npcs.push(w.maps.river.npcs[0]),
    w=>Object.assign(w.maps.river.npcs[1],{x:5,y:5}),
    w=>w.maps.river.npcs[1].script='missing',
    w=>w.maps.river.npcs=Array(7).fill(w.maps.river.npcs[0]),
    w=>w.maps.river.npc=w.maps.river.npcs[0],
    w=>w.scripts.west[0]=['WARP','river',7,4],
    w=>delete w.maps.beach.exits['>'],
    w=>w.maps.beach.exits['<']='nowhere',
    w=>w.maps.constructor=w.maps.beach,
    w=>{for(let i=4;i<=17;i++) w.maps['m'+i]=w.maps.cape;}
  ]){
    const w=structuredClone(shore);
    change(w);
    assert.throws(()=>parseProject(JSON.stringify(w)),String(change));
  }
});
