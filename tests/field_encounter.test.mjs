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
      const key=({a:'action',r:'right',l:'left',d:'down',u:'up',p:'pause',s:'step',h:'herb'})[ch];
      input(w,s,key);
      c.send(key);
      assert.ok(c.check(s),key);
    }
    return s;
  };
}
import {enemyDraft} from '../docs/engine/enemies.mjs';

test('flower steps only, repeated encounters and rewards agree on every input',async()=>{
  const go=await run();
  assert.equal(go('upuup').rng,42);
  assert.equal(go('dlr').battle,undefined);
  assert.equal(go('l').battle.foe.name,'小ガニ');
  const seed=go('').rng;
  assert.equal(go('papah').wounds,0);
  const s=go('a');
  assert.deepEqual([s.gold,s.xp,s.wounds,s.rng,s.event,s.battle],[3,3,1,seed,null,undefined]);
  assert.equal(go('rl').battle.foe.name,'小ガニ');
});

test('maps opt in and can force an encounter on every flower',async()=>{
  const w=structuredClone(adventure);
  delete w.maps.river.encounter;
  assert.equal((await run(w))('dlrlrl').rng,42);
  w.maps.river.encounter={enemy:0,chance:100};
  assert.equal((await run(w))('d').battle.foe.name,'潮ガニ');
  for(const [enemy,chance] of [[3,30],[-1,10],[0,0],[1,101],[2,1.5]]){
    w.maps.river.encounter={enemy,chance};
    assert.throws(()=>parseProject(JSON.stringify(w)),/花畑/);
  }
});

test('deleting another enemy preserves the flower enemy by identity',()=>{
  const w=structuredClone(adventure);
  w.scripts={};
  const d=enemyDraft(w);
  assert.equal(d.remove(2),false);
  assert.equal(d.remove(1),true);
  d.commit();
  assert.equal(w.maps.river.encounter.enemy,1);
  assert.equal(w.combat.enemies[1].name,'小ガニ');
});
