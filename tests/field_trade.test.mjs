import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {adventure} from '../docs/engine/adventure.mjs';
import {parseProject} from '../docs/engine/project.mjs';
import {input,start} from '../docs/engine/field.mjs';
import {createFerry} from '../docs/engine/wasm.mjs';

async function run(w=adventure){
  const c=await createFerry(readFileSync('docs/engine/ferry.wasm'),w);
  const s=start(w);
  return keys=>{
    for(const ch of keys){
      const key=({a:'action',r:'right',l:'left',d:'down',u:'up',p:'pause',s:'step'})[ch];
      input(w,s,key);
      c.send(key);
      assert.ok(c.check(s),key);
    }
    return s;
  };
}

const win='aaa'+'r'.repeat(19)+'uaaralaaaa';
test('rewards, cancellation, pause, full HP, herb purchase and insufficient funds',async()=>{
  const play=await run();
  const s=play(win);
  assert.deepEqual([s.gold,s.wounds],[12,4]);
  play('ldalra');
  assert.equal(s.service,0);
  play('alpasa');
  assert.deepEqual([s.paused,s.gold,s.wounds],[true,12,4]);
  play('pa');
  assert.deepEqual([s.receipt,s.gold,s.wounds],[1,4,0]);
  play('aala');
  assert.deepEqual([s.receipt,s.gold],[3,4]);
  play('aldala');
  assert.deepEqual([s.receipt,s.gold,s.medicine],[1,0,3]);
  play('aala');
  assert.deepEqual([s.receipt,s.gold,s.medicine],[2,0,3]);
  play('a'+'l'.repeat(17)+'ua');
  assert.deepEqual([s.battle.hp,s.battle.stock],[12,3]);
});

test('skipping the inn carries damage into the second encounter',async()=>{
  const play=await run();
  const s=play(win+'l'.repeat(19)+'ua');
  assert.equal(s.battle.hp,8);
});

test('full inventory does not charge and invalid prices are rejected',async()=>{
  const w=structuredClone(adventure);
  w.combat.medicine.count=255;
  const play=await run(w);
  const s=play(win+'lldala');
  assert.deepEqual([s.receipt,s.gold,s.medicine],[3,12,255]);
  for(const price of [0,256,1.5,'4']){
    w.scripts.shop[0][1]=price;
    assert.throws(()=>parseProject(JSON.stringify(w)),/料金/);
  }
});
