import {enemyDraft} from '../docs/engine/enemies.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {adventure} from '../docs/engine/adventure.mjs';
import {parseProject} from '../docs/engine/project.mjs';
import {removeState,setEquipment,setWeapon} from '../docs/engine/editing.mjs';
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
    w=>w.combat.medicine.count=256,
    w=>w.combat.medicine.heal=0,
    w=>w.combat.enemies[0].sprite='unknown',
    w=>w.combat.enemies[0].pixels='0'.repeat(511),
    w=>w.combat.enemies[0].pixels='4'.repeat(512),
    w=>w.combat.ally.hp=-1,
    w=>w.combat.enemies[0].moves[0].target='unknown',
    w=>w.combat.ally.flag='spear',
    w=>w.combat.weapons[0].item='light',
    w=>w.combat.weapons[1].item='spear',
    w=>w.combat.weapons[1].attack=256,
    w=>w.combat.weapons[1].skill='unknown',
    w=>w.combat.weapon=w.combat.weapons[0],
    w=>w.combat.growth.hp=0,
    w=>w.scripts.keeper[1]=['BATTLE',3],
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
    if(legacy){
      delete w.combat;
      delete w.maps.river.encounter;
      delete w.maps.cape.encounter;
      w.scripts.smith=w.scripts.armorer=[['END']];
      w.scripts.inn=[['END']];
      w.scripts.shop=[['END']];
    }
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

test('independent commands, casualties, healing and retry share one stock in JS and WASM',async()=>{
  const w=structuredClone(adventure);
  w.scripts.guard=[['SET','light'],['BATTLE',1],['END']];
  w.combat.enemies[1].hp=100;
  const world=parseProject(JSON.stringify(w));
  const c=await createFerry(readFileSync('docs/engine/ferry.wasm'),world);
  const s=start(world);
  function play(keys){
    for(const k of keys){
      const key=({a:'action',u:'up',d:'down',l:'left',r:'right'})[k];
      input(world,s,key);
      c.send(key);
      assert.ok(c.check(s),JSON.stringify([key,s.battle]));
    }
    return s.battle;
  }
  const b=play('ad');
  assert.equal(b.heal,null);
  play('raura'); // counter the rock, then guard the keeper against the claw
  assert.deepEqual([b.hp,b.allyHp,b.enemy],[9,8,96]);
  play('lula');
  assert.equal(b.hp,5);
  play('dr'); // cancel medicine
  assert.equal(b.heal,null);
  play('da'); // capped at 9, then hit for 10
  assert.deepEqual([b.hp,b.allyHp,b.selectAlly,s.medicine],[0,8,true,1]);
  play('ada');
  assert.deepEqual([b.allyHp,s.medicine],[4,0]);
  play('d');
  assert.equal(b.heal,null);
  play('a');
  assert.equal(b.allyHp,0);
  assert.deepEqual([play('a').hp,s.battle.allyHp,s.medicine],[9,8,2]);
});

test('old ally without HP still assists on guard and accepts vertical commands',async()=>{
  const w=structuredClone(adventure);
  delete w.combat.medicine;
  w.scripts.shop=[['END']];
  delete w.combat.growth.ally;
  delete w.combat.ally.skill;
  delete w.combat.ally.hp;
  w.scripts.guard=[['SET','light'],['BATTLE'],['END']];
  const world=parseProject(JSON.stringify(w));
  const c=await createFerry(readFileSync('docs/engine/ferry.wasm'),world);
  const s=start(world);
  for(const key of ['action','down','action','up','action']){
    input(world,s,key);
    c.send(key);
    assert.ok(c.check(s));
  }
  assert.deepEqual([s.battle.allyHp,s.battle.hp,s.battle.enemy],[0,1,7]);
});

test('enemy edits stay local until accepted and preserve BATTLE references across deletions',()=>{
  const w=structuredClone(adventure);
  w.maps.cape.encounter.partner=3;
  w.combat.enemies.splice(1,0,structuredClone(w.combat.enemies[0]));
  const battle=w.scripts.guard.findIndex(([op])=>op==='BATTLE');
  w.scripts.guard[battle]=['BATTLE',2];
  const edit=enemyDraft(w);
  assert.equal(edit.remove(0),false);
  assert.equal(edit.remove(2),false);
  assert.equal(edit.remove(1),true);
  assert.equal(edit.list[1].sprite,'crab');
  edit.list[1].hp=50;
  assert.equal(w.combat.enemies[2].hp,23);
  assert.equal(w.scripts.guard[battle][1],2);
  edit.commit();
  assert.deepEqual(w.scripts.guard[battle],['BATTLE',1]);
  assert.deepEqual(w.scripts.keeper[1],['BATTLE']);
  assert.equal(parseProject(JSON.stringify(w)).combat.enemies[1].hp,50);
});

test('legacy single weapon still equips on pickup and conflicting definitions are rejected',async()=>{
  const old=structuredClone(adventure);
  const parse=()=>parseProject(JSON.stringify(old));
  old.combat.weapon=old.combat.weapons[0];
  assert.throws(parse,/weapon/);
  delete old.combat.weapon;
  old.combat.weapons.push(old.combat.weapons[0]);
  assert.throws(parse,/weapons/);
  old.combat.weapon=old.combat.weapons[0];
  delete old.combat.weapons;
  const w=parse(),s=start(w);
  const c=await createFerry(readFileSync('docs/engine/ferry.wasm'),w);
  for(const k of ['action','action','action','right','right','up','action','action']){
    input(w,s,k);
    c.send(k);
    assert.ok(c.check(s),k);
  }
  assert.equal(s.equipped,'spear');
});

test('weapon edits survive JSON reload, change damage and leave chest events intact',async()=>{
  const draft=structuredClone(adventure);
  setWeapon(draft,'axe',null);
  setWeapon(draft,'spear',6);
  const w=parseProject(JSON.stringify(draft));
  assert.deepEqual(w.combat.weapons,[{item:'spear',attack:6,skill:'parry'},{item:'sword',attack:5}]);
  assert.deepEqual(w.scripts,adventure.scripts);
  const s=start(w),c=await createFerry(readFileSync('docs/engine/ferry.wasm'),w);
  const a='action';
  for(const k of [a,a,a,'right','right','up',a,a,...Array(17).fill('right'),'up',a,a]){
    input(w,s,k);
    c.send(k);
    assert.ok(c.check(s),k);
  }
  assert.equal(s.battle.enemy,3);
});

test('weapon editor supports legacy and unconfigured projects without altering defaults',()=>{
  const w=structuredClone(adventure);
  w.combat.weapon=w.combat.weapons[0];
  delete w.combat.weapons;
  setWeapon(w,'axe',1);
  assert.deepEqual(w.combat.weapons,[{item:'spear',attack:2,skill:'parry'},{item:'axe',attack:1}]);
  assert.ok(!('weapon' in w.combat));
  delete w.combat;
  assert.throws(()=>setWeapon(w,'missing',1),/未登録/);
  setWeapon(w,'spear',255);
  assert.deepEqual(w.combat.weapons,[{item:'spear',attack:255}]);
  const other={state:w.state};
  setWeapon(other,'axe',2);
  assert.deepEqual(other.combat.weapons,[{item:'axe',attack:2}]);
});

test('armor and weapons are mutually exclusive and protect item references',()=>{
  const draft=structuredClone(adventure);
  const parse=()=>parseProject(JSON.stringify(draft));
  draft.combat.armor.push({item:'spear',defense:2});
  assert.throws(parse,/armor/);
  draft.combat.armor.pop();
  setEquipment(draft,'spear','defense',4);
  assert.deepEqual(parse().combat.weapons,[{item:'axe',attack:4,skill:'double'},{item:'sword',attack:5}]);
  assert.throws(()=>removeState(draft,'items','spear'),/装備/);
  setEquipment(draft,'spear','defense',0);
  assert.throws(parse,/armor/);
  setWeapon(draft,'spear',3);
  assert.deepEqual(parse().combat.armor,[{item:'shield',defense:1},{item:'mail',defense:3},{item:'scale',defense:4}]);
});

test('XP thresholds, multiple gains, cap and old flag growth agree after each action',async()=>{
  for(const legacy of [false,true]){
    const w=structuredClone(adventure);
    w.scripts.guard=[['SET','victory'],['BATTLE'],['END']];
    const c=w.combat;
    c.enemies[0].hp=1;
    if(legacy){
      c.growth={flag:'victory',hp:3,attack:1};
      for(const e of c.enemies) delete e.xp;
    }else{
      c.growth.thresholds=[10,12,15];
      c.enemies[0].xp=8;
    }
    const world=parseProject(JSON.stringify(w)),s=start(world);
    const wasm=await createFerry(readFileSync('docs/engine/ferry.wasm'),world);
    function action(){
      input(world,s,'action');
      wasm.send('action');
      assert.ok(wasm.check(s));
    }
    action();
    assert.equal(s.battle.team.level,legacy?2:1);
    action();
    assert.equal(s.xp,legacy?0:8);
    action();
    assert.equal(s.battle.team.level,legacy?2:1);
    action();
    if(legacy) assert.deepEqual(s.victory,{gold:12});
    else assert.deepEqual(s.victory,{gain:8,from:1,to:4,gold:12});
    action();
    assert.deepEqual([s.battle.team.level,s.battle.team.hp,s.battle.team.attack],legacy?[2,12,4]:[4,18,6]);
    if(!legacy){
      action();
      for(let i=0;i<1250;i++){action();action();}
      assert.equal(s.xp,9999);
      assert.equal(s.victory.gain,0);
      assert.equal(s.victory.gold,0);
    }
  }
});

test('invalid XP and ambiguous growth rules are rejected',()=>{
  for(const patch of [
    {thresholds:[]},{thresholds:[10,10]},{thresholds:[20,10]},{thresholds:[0]},
    {thresholds:[256]},{thresholds:[1,2,3,4,5,6,7,8,9]},{flag:'victory'}
  ]){
    const w=structuredClone(adventure);
    Object.assign(w.combat.growth,patch);
    assert.throws(()=>parseProject(JSON.stringify(w)),/成長/);
  }
  for(const xp of [-1,256,1.5]){
    const w=structuredClone(adventure);
    w.combat.enemies[0].xp=xp;
    assert.throws(()=>parseProject(JSON.stringify(w)),/経験値/);
  }
});

test('weapon skills can be cancelled, spent once and recovered on retry in JS and WASM',async()=>{
  for(const skill of ['parry','double',null]){
    const w=structuredClone(adventure);
    if(skill) w.combat.weapons[0].skill=skill;
    else delete w.combat.weapons[0].skill;
    w.combat.enemies[0].hp=30;
    const s=start(w),c=await createFerry(readFileSync('docs/engine/ferry.wasm'),w);
    function play(keys){
      for(const k of keys){
        const key=({a:'action',b:'skill',p:'pause',r:'right',l:'left',u:'up',d:'down'})[k];
        input(w,s,key);
        c.send(key);
        assert.ok(c.check(s),key);
      }
    }
    play('aaarruaa'+'r'.repeat(17)+'ua');
    play('pbp');
    assert.equal(s.battle.selected,false);
    play('b');
    assert.equal(s.battle.selected,!!skill);
    play('r');
    assert.ok(s.battle.guard&&!s.battle.selected&&!s.battle.spent);
    play('lbab');
    assert.equal(s.battle.hp,skill==='parry'?9:7);
    assert.equal(s.battle.enemy,skill==='double'?20:25);
    assert.equal(s.battle.spent,!!skill);
    assert.equal(s.battle.selected,false);
    play(skill==='parry'?'aa':'a');
    assert.equal(s.battle.hp,0);
    play('ab');
    assert.equal(s.battle.turn,1);
    assert.equal(s.battle.selected,!!skill);
    assert.equal(s.battle.spent,false);
    play('labd');
    assert.equal(s.battle.heal,false);
    assert.equal(s.battle.selected,false);
  }
});

test('drops must refer to registered items and prevent accidental deletion',()=>{
  const w=structuredClone(adventure);
  w.combat.enemies[0].drop='mail';
  assert.throws(()=>removeState(w,'items','mail'),/ドロップ/);
  for(const id of ['light','unknown',null,1]){
    w.combat.enemies[0].drop=id;
    assert.throws(()=>parseProject(JSON.stringify(w)),/ドロップ/);
  }
});
