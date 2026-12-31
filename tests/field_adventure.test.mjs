import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fixture,keys} from '../tools/ferry_data.mjs';
import {adventure as w} from '../docs/engine/adventure.mjs';
import {input,start} from '../docs/engine/field.mjs';
import {createFerry} from '../docs/engine/wasm.mjs';

test('crossing, loss, retry, counterattack, revisit and return agree with C after each input',async()=>{
  const c=await createFerry(readFileSync('docs/engine/ferry.wasm'),w);
  const s=start(w);
  const actions=[],snapshots=[];
  function play(sequence){
    for(const k of sequence){
      const key=({a:'action',r:'right',l:'left',u:'up',p:'pause',s:'step'})[k];
      input(w,s,key);
      c.send(key);
      actions.push(keys.indexOf(key));
      const b=s.battle;
      snapshots.push([b?.hp??0,b?.enemy??0,b?.turn??0,+!!b?.guard,+!!s.cleared]);
      assert.ok(c.check(s),JSON.stringify([key,s.event,s.battle]));
    }
  }
  play('aaa'+'r'.repeat(19)+'uapaaas');
  assert.equal(s.battle.turn,1);
  play('paa');
  assert.equal(s.battle.hp,0);
  assert.equal(s.xp,0);
  assert.deepEqual(s.flags,{});
  play('aaralaa');
  assert.ok(s.flags.victory);
  assert.equal(s.xp,10);
  assert.ok(!s.flags.light);
  assert.equal(s.allyXp,0);
  play('aaa');
  assert.equal(s.battle,undefined);
  assert.ok(s.flags.light);
  play('a'+'l'.repeat(19)+'ua');
  assert.equal(s.battle.index,1);
  assert.deepEqual(s.battle.team,{level:2,defense:0,hp:12,attack:4,assist:1});
  assert.ok(!s.flags.report);
  play('ralaaa');
  assert.equal(s.battle.recovered,1);
  assert.equal(s.battle.enemy,7);
  play('aa');
  assert.ok(s.flags.report);
  assert.equal(s.xp,25);
  assert.equal(s.allyXp,15);
  assert.ok(!s.cleared);
  play('a');
  assert.ok(s.cleared);
  play('rpa');
  assert.equal(s.x,5);
  const cc=process.env.CC||'cc';
  if(spawnSync(cc,['--version']).error?.code==='ENOENT') return;
  const dir=mkdtempSync(join(tmpdir(),'battle-'));
  try{
    writeFileSync(join(dir,'ferry.h'),fixture(false,w));
    const bin=join(dir,'battle');
    execFileSync(cc,['-std=c99','-DCHECK_BATTLE','-Iengine','-I'+dir,
      'engine/field.c','tests/field_replay.c','-o',bin]);
    const output=execFileSync(bin,[],{input:actions.join('\n'),encoding:'utf8'});
    assert.deepEqual(output.trim().split('\n').map(line=>JSON.parse(line).slice(-5)),snapshots);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

test('optional harpoon applies on retry and stacks with growth and the keeper',async()=>{
  const c=await createFerry(readFileSync('docs/engine/ferry.wasm'),w);
  const s=start(w);
  function play(...keys){
    for(const k of keys){
      input(w,s,k);
      c.send(k);
      assert.ok(c.check(s),k);
    }
  }
  const a='action',r='right',l='left',u='up';
  play(a,a,a,r,r,u,a,a,...Array(17).fill(r),u,a);
  assert.equal(s.battle.team.attack,5);
  play(a,a);
  assert.equal(s.battle.hp,0);
  play(a,a,r,a,l,a);
  assert.ok(s.flags.victory);
  play(a,a,...Array(19).fill(l),u,a);
  assert.equal(s.battle.team.attack,6);
  play(r,a);
  assert.equal(s.battle.enemy,16);
  play(l,a,a);
  assert.equal(s.battle.enemy,6);
  play(r,a,a);
  assert.equal(s.cleared,true);
});

test('two weapons keep separate ownership and battle equipment in JS and WASM',async()=>{
  const c=await createFerry(readFileSync('docs/engine/ferry.wasm'),w);
  const s=start(w);
  function play(...keys){
    for(const k of keys){
      input(w,s,k);
      c.send(k);
      assert.ok(c.check(s),k);
    }
  }
  const a='action';
  play(a,a,a,'right','right','up',a,a,'equip:axe');
  assert.equal(s.equipped,'spear');
  play(...Array(14).fill('right'),'down',a,a);
  assert.ok(s.items.includes('axe'));
  assert.equal(s.equipped,'spear');
  play('pause','equip:axe','pause');
  assert.equal(s.equipped,'spear');
  play('unequip');
  assert.equal(s.equipped,null);
  play('equip:spear','equip:axe','right','right','right','up',a,'equip:spear',a);
  assert.equal(s.equipped,'axe');
  assert.equal(s.battle.team.attack,7);
  assert.equal(s.battle.enemy,5);
});

test('armor reduces hero damage independently of weapons and guarding in JS and WASM',async()=>{
  for(const defense of [0,1,255]){
    const world=structuredClone(w);
    world.combat.armor[0].defense=defense||1;
    const c=await createFerry(readFileSync('docs/engine/ferry.wasm'),world),s=start(world);
    function play(...keys){
      for(const k of keys){
        input(world,s,k);
        c.send(k);
        assert.ok(c.check(s),k);
      }
    }
    const a='action';
    play(a,a,a,'right','right','down',a,a,'up',a,a);
    assert.equal(s.armor,'shield');
    play('removeArmor');
    assert.equal(s.equipped,'spear');
    assert.equal(s.armor,null);
    if(defense) play('equip:shield');
    play(...Array(17).fill('right'),'up',a,a);
    assert.equal(s.battle.hp,defense?8:7);
    assert.equal(s.battle.enemy,7);
    play('right',a);
    assert.equal(s.battle.hp,defense?8:7);
    assert.equal(s.battle.enemy,2);
  }
});
