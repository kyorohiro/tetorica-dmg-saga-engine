import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {adventure} from '../docs/engine/adventure.mjs';
import {input,start} from '../docs/engine/field.mjs';
import {createFerry} from '../docs/engine/wasm.mjs';
import {renderer} from '../docs/engine/draw.mjs';
import {connect,removeScript} from '../docs/engine/editing.mjs';
import {parseProject} from '../docs/engine/project.mjs';

test('stairs, guarded chest, return and repeat visit match WASM at each step',async()=>{
  const w=parseProject(JSON.stringify(adventure)),s=start(w),draw=renderer(w);
  const c=await createFerry(readFileSync('docs/engine/ferry.wasm'),w);
  function play(keys){
    for(const ch of keys){
      const key=({r:'right',l:'left',u:'up',d:'down',a:'action'})[ch];
      input(w,s,key);
      c.send(key);
      assert.ok(c.check(s),key);
      const frame=draw(s),{video}=c.frame();
      for(const k of ['vram','oam']) assert.deepEqual(video[k],frame[k]);
    }
  }
  play('aaa'+'r'.repeat(19)+'uaaralaaaa');
  for(const visit of [1,2]){
    play(visit===1?'rrr':'r');
    assert.deepEqual([s.map,s.x,s.y],['cave',2,7]);
    play('rrruuuurrrrrrdddrr');
    assert.deepEqual([s.map,s.x,s.y,s.visits.vault],['vault',12,1,visit]);
    play('ddddddllllllluulllda');
    if(visit===1){
      assert.match(s.dialogue,/おとがする/);
      play('a');
      assert.equal(s.battle.foe.name,'潮ガニ');
      assert.ok(!s.items.includes('scale'));
      play('arala');
      assert.equal(s.chestLoot,'scale');
      assert.equal(s.armor,'scale');
    }else{
      assert.equal(s.dialogue,'からっぽだ。');
      assert.equal(s.items.filter(id=>id==='scale').length,1);
    }
    play('aurrrddrrrrrrruuuuuur');
    assert.deepEqual([s.map,s.x,s.y],['cave',12,6]);
    play('luuullllllddddllll');
    assert.deepEqual([s.map,s.x,s.y],['cape',12,5]);
  }
  play('l'.repeat(21)+'ua');
  assert.equal(s.battle.foe.name,'岩ガニ');
});

test('stair destinations are validated and editing preserves the other exits',()=>{
  const w=structuredClone(adventure);
  const id=connect(w,'cape','v','vault',12,1);
  assert.equal(w.maps.cape.exits['<'],'west');
  assert.deepEqual(w.scripts[id][0],['WARP','vault',12,1]);
  assert.throws(()=>removeScript(w,id),/使用中/);
  assert.throws(()=>connect(w,'cape','v','vault',13,1),/地面/);
  parseProject(JSON.stringify(w));
  delete w.maps.cave.exits['^'];
  assert.throws(()=>parseProject(JSON.stringify(w)),/cave/);
});
