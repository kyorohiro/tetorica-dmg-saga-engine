import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {adventure} from '../docs/engine/adventure.mjs';
import {parseProject} from '../docs/engine/project.mjs';
import {removeState} from '../docs/engine/editing.mjs';
import {input,start} from '../docs/engine/field.mjs';
import {createFerry} from '../docs/engine/wasm.mjs';

test('combat JSON survives export, rejects invalid actions, names, IDs and dangling bindings',()=>{
  const parse=w=>parseProject(JSON.stringify(w));
  assert.deepEqual(parse(adventure),adventure);
  for(const change of [
    w=>w.combat.enemies[0].moves=[],
    w=>w.combat.enemies[1].moves[0].damage=256,
    w=>w.combat.enemies[0].moves[0].cue='a',
    w=>w.combat.enemies[0].moves[0].counter=1,
    w=>w.combat.enemies[0].kana='あいうえおか',
    w=>w.combat.ally.flag='spear',
    w=>w.combat.weapon.item='light',
    w=>w.combat.growth.hp=0,
    w=>w.scripts.keeper[1]=['BATTLE',2],
    w=>w.scripts.keeper[1]=['BATTLE',null]
  ]){
    const w=structuredClone(adventure);
    change(w);
    assert.throws(()=>parse(w));
  }
  assert.throws(()=>removeState(structuredClone(adventure),'items','spear'),/装備/);
});

test('legacy battle and customized one-move enemy both replay through WASM',async()=>{
  for(const legacy of [true,false]){
    const w=structuredClone(adventure);
    w.scripts.guard=[['BATTLE'],['END']];
    if(legacy) delete w.combat;
    else Object.assign(w.combat.enemies[0],{hp:7,moves:[{cue:'くる！',damage:1,counter:false}]});
    const world=parseProject(JSON.stringify(w));
    const c=await createFerry(readFileSync('docs/engine/ferry.wasm'),world);
    const s=start(world);
    for(const k of ['action','action','action']){
      input(world,s,k);
      c.send(k);
      assert.ok(c.check(s));
    }
    assert.deepEqual([s.battle.hp,s.battle.enemy],legacy?[0,6]:[7,1]);
  }
});
