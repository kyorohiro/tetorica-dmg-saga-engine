import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ferry} from '../docs/engine/ferry.mjs';
import {adventure} from '../docs/engine/adventure.mjs';
import {input,start,position} from '../docs/engine/field.mjs';
import {parseProject} from '../docs/engine/project.mjs';
import {paintTile} from '../docs/engine/editing.mjs';
import {renderer} from '../docs/engine/draw.mjs';
import {createFerry} from '../docs/engine/wasm.mjs';
import {analyze} from '../docs/engine/reach.mjs';

async function setup(){
  const w=structuredClone(ferry);
  const n=w.maps.river.npc;
  n.walk='right';
  const wasm=await createFerry(readFileSync('docs/engine/ferry.wasm'),w);
  const s=start(w), draw=renderer(w);
  function play(...keys){
    for(const k of keys){
      input(w,s,k);
      wasm.send(k);
      assert.ok(wasm.check(s),k);
      assert.deepEqual(wasm.frame().video.oam,draw(s).oam);
    }
  }
  return {play,s,n};
}

test('a walking actor blocks the new cell and keeps its original history key',async()=>{
  const {play,s,n}=await setup();
  play('left','right');
  assert.deepEqual(position(n,s,0),{x:6,y:4});
  play('right','up','action','left');
  assert.equal(s.y,5);
  assert.equal(s.look[0],'down');
  assert.equal(s.event.actor,'river/5,4');
  assert.ok(s.comparisons['river/5,4']);
  assert.equal(s.phase,1);
  while(s.dialogue) play('action');
  play('left');
  assert.equal(s.away,0);
  assert.equal(s.look[0],'left');
});

test('the walker waits for an occupied destination and turns to the speaker',async()=>{
  const {play,s}=await setup();
  play('right','up','left');
  assert.equal(s.away,0);
  assert.equal(s.x,6);
  play('action');
  assert.equal(s.look[0],'right');
  assert.ok(s.dialogue);
});

test('routes reserve walkable ground and cannot overlap props or another route',()=>{
  const w=structuredClone(adventure),m=w.maps.river;
  assert.throws(()=>paintTile(w,'river',2,7,'T'),/人物/);
  const validate=()=>parseProject(JSON.stringify(w));
  m.npcs[0].walk='right';
  m.npcs[1].walk='left';
  assert.throws(validate,/npcs/);
  m.npcs[1].kind='npc';
  delete m.npcs[1].openWhen;
  assert.throws(validate,/往復先/);
  delete m.npcs[1].walk;
  m.npcs[1].x=6;
  assert.throws(validate,/npcs/);
});

test('reachability allows crossing a vacated cell after two steps',()=>{
  const w=structuredClone(ferry),m=w.maps.river;
  m.rows=Array(10).fill('TTTTTTTTTTTTTTTT');
  m.rows[5]='TTTTT.....>TTTTT';
  m.rows[4]='TTTTTTT.TTTTTTTT';
  Object.assign(m.npc,{x:7,y:5});
  assert.ok(analyze(w).issues.some(t=>t.kind==='map'&&t.map==='cape'));
  m.npc.walk='up';
  const result=analyze(w);
  assert.ok(result.complete);
  assert.ok(!result.issues.some(t=>t.kind==='map'));
  const demo=analyze(adventure);
  assert.ok(demo.complete);
  assert.deepEqual(demo.issues,[]);
});

test('the family at the ferry sees the boat return after the lighthouse battle',async()=>{
  const w=parseProject(JSON.stringify(adventure));
  const wasm=await createFerry(readFileSync('docs/engine/ferry.wasm'),w);
  const s=start(w), draw=renderer(w);
  function walk(keys){
    for(const ch of keys){
      const key=({a:'action',l:'left',r:'right',u:'up'})[ch];
      input(w,s,key);
      wasm.send(key);
      assert.ok(wasm.check(s),key);
      const {video}=wasm.frame(),frame=draw(s);
      for(const k of ['oam','vram']) assert.ok(Buffer.from(frame[k]).equals(video[k]),key+' '+k);
    }
    return s.dialogue;
  }
  assert.match(walk('llrua'),/ふねが こない/);
  assert.equal(s.event.actor,'river/3,4');
  assert.equal(s.x,4);
  walk('aruaaa');
  assert.ok(s.items.includes('pass'));
  assert.match(walk('llrua'),/ふなのり/);
  assert.match(walk('a'+'r'.repeat(8)+'ua'),/くらくて/);
  walk('a'+'r'.repeat(12)+'uaaralaaaa');
  assert.ok(s.flags.light);
  assert.match(walk('l'.repeat(12)+'ua'),/なわを ようい/);
  assert.match(walk('a'+'l'.repeat(8)+'ua'),/おとうさんの ふねだ/);
  assert.equal(s.event.actor,'river/3,4');
});

test('both shops have solid furniture and return to their own doorstep on each visit',async()=>{
  for(const [map,x] of [['inn',9],['smith',6]]){
    const w=structuredClone(adventure);
    w.start={map:'cape',x,y:5,facing:'down'};
    const s=start(w),draw=renderer(w);
    const wasm=await createFerry(readFileSync('docs/engine/ferry.wasm'),w);
    function walk(...keys){
      for(const key of keys){
        input(w,s,key);
        wasm.send(key);
        assert.ok(wasm.check(s),key);
        const {video}=wasm.frame(),frame=draw(s);
        for(const k of ['vram','oam']) assert.deepEqual(video[k],frame[k]);
      }
    }
    for(const visit of [1,2]){
      walk('action');
      assert.deepEqual([s.map,s.visits[map],s.x,s.y],[map,visit,8,5]);
      walk('right','up','right','right');
      assert.deepEqual([s.x,s.y],[9,4]);
      walk('down','left','down');
      assert.deepEqual([s.map,s.x,s.y],['cape',x,5]);
    }
  }
});
