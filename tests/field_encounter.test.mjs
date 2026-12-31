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
      const key=({a:'action',t:'target',b:'skill',r:'right',l:'left',d:'down',u:'up',p:'pause',s:'step',h:'herb'})[ch];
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

test('shell unlocks the angler reward once, including when the shield was already found',async()=>{
  const go=await run();
  assert.equal(go('dlrl').loot,undefined);
  assert.equal(go('aa').loot,'shell');
  assert.match(go('lla').dialogue,/おれい/);
  assert.equal(go('').armor,'shield');
  assert.match(go('aa').dialogue,/だいじ/);
  assert.deepEqual(go('').items,['shell','shield']);
  const again=await run();
  const s=again('dlrlaarlaa');
  assert.equal(s.xp,6);
  assert.equal(s.loot,undefined);
  assert.deepEqual(s.items,['shell']);
  const first=await run();
  assert.match(first('rrdaalldlrlaalla').dialogue,/だいじ/);
  assert.deepEqual(first('').items,['shield','shell']);
});

test('scripted victory gives equipment before the next HAS, including without XP',async()=>{
  const w=structuredClone(adventure);
  delete w.combat.growth;
  for(const e of w.combat.enemies) delete e.xp;
  w.combat.enemies[2].drop='axe';
  w.scripts.guard=[['BATTLE',2],['HAS','axe',4],['SAY','なし'],['END'],['SAY','おの'],['END']];
  const go=await run(parseProject(JSON.stringify(w)));
  assert.deepEqual(go('aa').items,[]);
  const s=go('a');
  assert.equal(s.dialogue,'おの');
  assert.equal(s.equipped,'axe');
  assert.equal(s.loot,'axe');
});

test('cape pair targets without spending turns, retries both and pays only on full victory',async()=>{
  const go=await run();
  const s=go('aaa'+'r'.repeat(12)+'d');
  assert.equal(s.battle.partner.name,'小ガニ');
  go('ptp');
  assert.equal(s.battle.target,false);
  go('t');
  assert.equal(s.battle.turn,1);
  go('a');
  assert.deepEqual([s.battle.enemy,s.battle.partnerHp,s.battle.hp],[12,3,6]);
  go('a');
  assert.deepEqual([s.battle.target,s.battle.partnerHp,s.battle.hp,s.xp],[false,0,0,0]);
  go('a');
  assert.deepEqual([s.battle.enemy,s.battle.partnerHp,s.battle.hp],[12,6,9]);
  go('arala');
  assert.deepEqual([s.battle.hp,s.battle.enemy,s.battle.partnerHp],[3,3,6]);
  go('a');
  assert.deepEqual([s.battle.hp,s.battle.target,s.xp],[2,true,0]);
  go('aa');
  assert.equal(s.battle,undefined);
  assert.deepEqual([s.gold,s.xp,s.loot],[12,10,undefined]);
});

test('defeating the leader first keeps the partner active and retargets after a parry',async()=>{
  const w=structuredClone(adventure);
  w.combat.enemies[0].hp=8;
  const go=await run(w);
  const s=go('aaarruaa'+'r'.repeat(10)+'d');
  go('ba');
  assert.deepEqual([s.battle.hp,s.battle.enemy,s.battle.partnerHp],[8,3,6]);
  go('ra');
  assert.deepEqual([s.battle.enemy,s.battle.target,s.gold,s.xp],[0,true,0,0]);
  go('t');
  assert.equal(s.battle.target,true);
  go('laa');
  assert.equal(s.battle,undefined);
  assert.deepEqual([s.gold,s.xp],[12,10]);
});

test('partner references survive enemy deletion and reject invalid slots',()=>{
  const w=structuredClone(adventure);
  delete w.maps.river.encounter;
  w.scripts={};
  const d=enemyDraft(w);
  assert.equal(d.remove(2),false);
  assert.equal(d.remove(1),true);
  d.commit();
  assert.equal(w.maps.cape.encounter.partner,1);
  for(const partner of [-1,3,0.5,null]){
    const invalid=structuredClone(adventure);
    invalid.maps.cape.encounter.partner=partner;
    assert.throws(()=>parseProject(JSON.stringify(invalid)),/花畑/);
  }
});

test('both party members focus the same foe while enemies can attack separate members',async()=>{
  const w=structuredClone(adventure);
  w.scripts.guard=[['SET','light'],['END']];
  w.maps.river.encounter={enemy:0,partner:2,chance:100};
  w.combat.enemies[2].moves[0].target='ally';
  const go=await run(w);
  const s=go('adtuta');
  assert.deepEqual([s.battle.enemy,s.battle.partnerHp,s.battle.hp,s.battle.allyHp],[12,2,7,7]);
  go('rt');
  assert.equal(s.battle.allyGuard,true);
  go('urta');
  assert.deepEqual([s.battle.enemy,s.battle.partnerHp,s.battle.hp,s.battle.allyHp],[9,2,7,7]);
});

test('split attacks, independent counters and automatic retargeting',async()=>{
  const w=structuredClone(adventure);
  w.scripts.guard=[['SET','light'],['END']];
  w.maps.river.encounter={enemy:0,partner:2,chance:100};
  w.combat.enemies[2].moves[0].target='ally';
  const go=await run(w);
  const s=go('aduta');
  const health=()=>[s.battle.enemy,s.battle.partnerHp,s.battle.hp,s.battle.allyHp];
  assert.deepEqual(health(),[9,5,7,7]);
  go('rura');
  assert.deepEqual(health(),[6,4,7,7]);
  go('lala');
  assert.deepEqual([s.battle.enemy,s.battle.partnerHp,s.battle.target,s.battle.allyTarget],[0,2,true,true]);
  go('a');
  assert.equal(s.battle,undefined);
  assert.equal(s.xp,10);
});

test('split attacks can end both foes in one turn, passive assists follow the hero',async()=>{
  const w=structuredClone(adventure);
  w.scripts.guard=[['SET','light'],['END']];
  w.maps.river.encounter={enemy:0,partner:2,chance:100};
  w.combat.enemies[0].hp=3;
  w.combat.enemies[2].hp=1;
  const s=(await run(w))('aduta');
  assert.equal(s.battle,undefined);
  assert.equal(s.gold,12);
  delete w.combat.growth.ally;
  delete w.combat.ally.skill;
  delete w.combat.ally.hp;
  w.combat.enemies[2].hp=4;
  const b=(await run(w))('adta').battle;
  assert.deepEqual([b.enemy,b.partnerHp,b.target,b.allyTarget],[3,0,false,false]);
});

function venom({pair=false,ally=false}={}){
  const w=structuredClone(adventure);
  w.scripts.guard=ally?[['SET','light'],['END']]:[['GIVE','spear'],['END']];
  w.maps.river.encounter={enemy:0,chance:100,...(pair?{partner:2}:{})};
  for(const i of [0,2]){
    const e=w.combat.enemies[i];
    e.hp=50;
    e.moves=Array.from({length:4},(_,j)=>({
      cue:'つめ！',damage:1,counter:false,target:ally?'ally':'hero',poison:j===0
    }));
  }
  return parseProject(JSON.stringify(w));
}

test('poison starts next turn, ignores subsequent guarding and expires after two ticks',async()=>{
  const go=await run(venom());
  const b=go('ada').battle;
  assert.deepEqual([b.hp,b.poison],[8,2]);
  go('ra');
  assert.deepEqual([b.hp,b.poison],[7,1]);
  go('aa');
  assert.deepEqual([b.hp,b.poison],[6,0]);
  go('a');
  assert.deepEqual([b.hp,b.poison],[6,0]);
});

test('guard and parry prevent poison, medicine clears it before the next tick',async()=>{
  for(const key of ['r','b']){
    const go=await run(venom());
    const b=go('ad'+key+'a').battle;
    assert.deepEqual([b.hp,b.poison],[9,0]);
  }
  const go=await run(venom({ally:true}));
  const b=go('ada').battle;
  assert.deepEqual([b.hp,b.poison,b.allyHp,b.allyPoison],[9,0,7,2]);
  go('uda');
  assert.deepEqual([b.allyHp,b.allyPoison],[7,0]);
});

test('two doses refresh once, poison can defeat the party and retry clears it',async()=>{
  const w=venom({pair:true});
  w.combat.hp=6;
  w.combat.enemies[0].moves[1].poison=true;
  const go=await run(w);
  const s=go('adaa');
  assert.deepEqual([s.battle.hp,s.battle.poison],[1,2]);
  go('ra');
  assert.equal(s.battle.hp,0);
  go('a');
  assert.deepEqual([s.battle.hp,s.battle.poison],[6,0]);
  w.combat.enemies[0].moves[0].poison=1;
  assert.throws(()=>parseProject(JSON.stringify(w)),/行動/);
});

test('recovery uses starting HP, replaces a counterable attack once and caps at max',async()=>{
  const w=structuredClone(adventure);
  w.maps.river.encounter={enemy:0,chance:100};
  const e=w.combat.enemies[0];
  e.hp=6;
  e.recovery={percent:50,heal:255};
  const go=await run(w);
  const b=go('aaada').battle;
  assert.deepEqual([b.enemy,b.hp,b.recovered],[3,7,0]);
  go('ra');
  assert.deepEqual([b.enemy,b.hp,b.recovered],[6,7,1]);
  go('la');
  assert.deepEqual([b.enemy,b.hp],[3,5]);
  assert.equal(go('ra').battle,undefined);
});

test('identical foes recover independently and a lethal strike cancels the forecast',async()=>{
  const w=structuredClone(adventure);
  w.maps.river.encounter={enemy:2,partner:2,chance:100};
  w.combat.enemies[2].recovery={percent:50,heal:3};
  const go=await run(w);
  const b=go('aaadata').battle;
  assert.deepEqual([b.enemy,b.partnerHp,b.recovered],[6,3,1]);
  go('ra');
  assert.deepEqual([b.enemy,b.partnerHp,b.recovered],[6,6,3]);
  const again=await run(w);
  const next=again('aaadaa').battle;
  assert.deepEqual([next.enemy,next.partnerHp,next.recovered],[0,6,0]);
});

test('recovery rejects invalid thresholds and healing amounts',()=>{
  const w=structuredClone(adventure);
  for(const [percent,heal] of [[0,1],[100,1],[50.5,1],[50,0],[50,256]]){
    w.combat.enemies[0].recovery={percent,heal};
    assert.throws(()=>parseProject(JSON.stringify(w)),/回復/);
  }
});

test('keeper gains from joined battles and heals above the original HP cap',async()=>{
  const w=structuredClone(adventure);
  w.scripts.guard=[['SET','light'],['END']];
  w.maps.river.encounter={enemy:2,chance:100};
  w.combat.enemies[2].moves[0].target='ally';
  const go=await run(w);
  const s=go('adaa');
  assert.deepEqual(s.victory.ally,{gain:3,from:1,to:2});
  assert.equal(s.allyXp,3);
  const b=go('d').battle;
  assert.deepEqual([b.allyMax,b.allyHp,b.team.assist],[10,10,2]);
  go('a');
  assert.deepEqual([b.allyHp,b.enemy],[9,1]);
  go('uda');
  assert.equal(b.allyHp,10);
  assert.equal(s.allyXp,6);
  assert.deepEqual(s.victory.ally,{gain:3,from:2,to:2});
  delete w.combat.growth.ally;
  const legacy=(await run(w))('adaa');
  assert.equal(legacy.allyXp,0);
  assert.equal(legacy.victory.ally,undefined);
});

test('keeper growth rejects unordered levels, excessive HP and passive helpers',()=>{
  const w=structuredClone(adventure);
  const a=w.combat.growth.ally;
  const parse=()=>parseProject(JSON.stringify(w));
  for(const t of [[],[0],[4,4],[5,2],[256],[1,2,3,4,5,6,7,8,9]]){
    a.thresholds=t;
    assert.throws(parse,/仲間の成長/);
  }
  a.thresholds=[1,2,3,4];
  a.hp=250;
  assert.throws(parse,/仲間の成長/);
  a.hp=2;
  delete w.combat.ally.skill;
  delete w.combat.ally.hp;
  assert.throws(parse,/仲間の成長/);
});

test('spark hits both foes alongside a weapon skill, keeping separate choices and charges',async()=>{
  const w=structuredClone(adventure);
  w.scripts.guard=[['SET','light'],['GIVE','spear'],['END']];
  w.maps.river.encounter={enemy:0,partner:2,chance:100};
  w.combat.enemies[2].moves[0].target='ally';
  const go=await run(w);
  const b=go('adbubt').battle;
  assert.deepEqual([b.selected,b.allySelected,b.allyTarget],[true,true,false]);
  go('btr');
  assert.deepEqual([b.selected,b.allySelected,b.allyTarget,b.allyGuard],[true,false,true,true]);
  go('ba');
  assert.deepEqual([b.enemy,b.partnerHp,b.hp,b.allyHp],[5,4,9,7]);
  assert.deepEqual([b.spent,b.allySpent,b.allyGuard],[true,true,false]);
  go('bub');
  assert.deepEqual([b.selected,b.allySelected],[false,false]);
});

test('spark can replace medicine, resets on retry and requires a configured active companion',async()=>{
  const w=structuredClone(adventure);
  w.scripts.guard=[['SET','light'],['END']];
  w.maps.river.encounter={enemy:0,chance:100};
  const foe=w.combat.enemies[0];
  foe.hp=90;
  foe.moves=[{cue:'はさみ',damage:1,target:'ally',counter:false},{cue:'つめ',damage:20,counter:false}];
  const go=await run(w);
  const b=go('adaubd').battle;
  assert.deepEqual([b.allySelected,b.heal],[false,true]);
  go('ba');
  assert.deepEqual([b.enemy,b.allySpent,b.hp,go('').medicine],[81,true,0,2]);
  go('aa');
  assert.equal(b.allyHp,0);
  const retry=go('aub').battle;
  assert.deepEqual([retry.allySpent,retry.allySelected],[false,true]);
  delete w.combat.ally.skill;
  assert.equal((await run(w))('adub').battle.allySelected,false);
  w.combat.ally.skill='parry';
  assert.throws(()=>parseProject(JSON.stringify(w)),/ally/);
  w.combat.ally.skill='spark';
  delete w.combat.ally.hp;
  delete w.combat.growth.ally;
  assert.throws(()=>parseProject(JSON.stringify(w)),/ally/);
});
