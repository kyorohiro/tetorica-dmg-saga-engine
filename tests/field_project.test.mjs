import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ferry} from '../docs/engine/ferry.mjs';
import {parseProject} from '../docs/engine/project.mjs';
import {input,start,objective,tileAt,lampLit} from '../docs/engine/field.mjs';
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

test('state declarations check namespaces, limits and bindings, preserving older files',()=>{
  const old=structuredClone(ferry);
  delete old.state;
  assert.deepEqual(parseProject(JSON.stringify(old)).state,ferry.state);
  for(const change of [
    w=>w.state.flags.pass='duplicate', w=>w.state.bridge='missing',
    w=>w.state.lamp='missing', w=>w.state.flags.constructor='invalid',
    w=>w.hints[0].when='missing', w=>w.hints[0].map='missing',
    w=>w.scripts.guard[0][1]='report', w=>w.scripts.guard[8][1]='pass',
    w=>{for(let i=0;i<14;i++) w.state.items['i'+i]='item';}
  ]){
    const w=structuredClone(ferry);
    change(w);
    assert.throws(()=>parseProject(JSON.stringify(w)));
  }
});

test('last slot can open the bridge, and an item can light the lamp',async()=>{
  const data=structuredClone(ferry);
  for(let i=0;i<13;i++) data.state.items['i'+i]='item';
  data.state.bridge='report';
  data.state.lamp='pass';
  data.scripts.guard=[['GIVE','pass'],['SET','report'],['END']];
  const w=parseProject(JSON.stringify(data)), s=start(w);
  const wasm=await createFerry(readFileSync('docs/engine/ferry.wasm'),w);
  assert.equal(tileAt(w,s,8,5),'~');
  assert.equal(lampLit(w,s),false);
  input(w,s,'action');
  wasm.send('action');
  assert.ok(wasm.check(s));
  assert.equal(tileAt(w,s,8,5),'=');
  assert.equal(lampLit(w,s),true);
  assert.equal(objective(w,s),w.hints[0].text);
  assert.deepEqual(wasm.frame().video.vram,renderer(w)(s).vram);
  delete data.state.bridge;
  delete data.state.lamp;
  const unbound=parseProject(JSON.stringify(data));
  assert.equal(tileAt(unbound,start(unbound),8,5),'=');
  assert.equal(lampLit(unbound,s),false);
});

test('prop visuals use known state IDs and do not change event bindings',async()=>{
  const {removeState}=await import('../docs/engine/editing.mjs');
  const w=parseProject(readFileSync('docs/engine/key.json','utf8'));
  const [door,chest]=w.maps.wood.npcs;
  assert.throws(()=>removeState(w,'items','key'),/宝箱/);
  assert.throws(()=>removeState(w,'flags','unlocked'),/森の扉/);
  const draw=renderer(w),s=start(w);
  const sprites=()=>draw(s).oam.slice(16,64);
  const initial=sprites();
  s.items.push('key');
  const carrying=sprites();
  assert.deepEqual(carrying.slice(0,24),initial.slice(0,24));
  assert.notDeepEqual(carrying.slice(24),initial.slice(24));
  s.flags.unlocked=true;
  assert.notDeepEqual(sprites().slice(0,24),initial.slice(0,24));
  door.openWhen='unknown';
  assert.throws(()=>parseProject(JSON.stringify(w)));
  delete door.openWhen;
  chest.kind='npc';
  assert.throws(()=>parseProject(JSON.stringify(w)));
  chest.kind='unknown';
  delete chest.openWhen;
  assert.throws(()=>parseProject(JSON.stringify(w)));
});
