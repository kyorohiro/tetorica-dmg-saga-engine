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

const win='aaa'+'r'.repeat(19)+'uaaralaaaa';
test('rewards, cancellation, pause, full HP, herb purchase and insufficient funds',async()=>{
  const play=await run();
  const s=play(win);
  assert.deepEqual([s.gold,s.wounds],[12,4]);
  play('ldaualra');
  assert.equal(s.service,0);
  play('alpasa');
  assert.deepEqual([s.paused,s.gold,s.wounds],[true,12,4]);
  play('pa');
  assert.deepEqual([s.receipt,s.gold,s.wounds],[1,4,0]);
  assert.equal(s.restoredHp,4);
  play('aala');
  assert.equal(s.restoredHp,undefined);
  assert.deepEqual([s.receipt,s.gold],[3,4]);
  play('adldala');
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

test('only field use spends a herb, caps HP and carries stock through defeat and retry',async()=>{
  const play=await run();
  const s=play(win.slice(0,-2));
  play('h');
  assert.deepEqual([s.wounds,s.medicine],[4,2]);
  play('aaphp');
  assert.deepEqual([s.wounds,s.medicine],[4,2]);
  play('hh');
  assert.deepEqual([s.wounds,s.medicine,s.gold],[0,1,12]);
  play('l'.repeat(19)+'uah');
  assert.deepEqual([s.battle.hp,s.battle.stock,s.medicine],[12,1,1]);
  for(let i=0;i<20&&(s.battle.hp||s.battle.allyHp);i++) play('a');
  play('a');
  assert.deepEqual([s.battle.hp,s.battle.stock,s.medicine],[12,1,1]);
});

test('field herbs use the configured strength and cannot be spent twice at zero stock',async()=>{
  const w=structuredClone(adventure);
  w.combat.medicine={count:1,heal:2};
  const play=await run(w);
  const s=play(win+'hh');
  assert.deepEqual([s.wounds,s.medicine],[2,0]);
  play('l'.repeat(19)+'ua');
  assert.deepEqual([s.battle.hp,s.battle.stock],[10,0]);
});

test('gear shops sell once, keep equipped gear and reject unaffordable purchases',async()=>{
  const play=await run();
  const s=play(win+'lllldauaa');
  assert.equal(s.gold,12);
  play('ala');
  assert.deepEqual([s.gold,s.equipped,s.receipt],[4,'sword',1]);
  play('aala');
  assert.deepEqual([s.gold,s.receipt],[4,3]);
  play('adldala');
  assert.deepEqual([s.gold,s.armor,s.receipt],[4,null,2]);
  const armor=await run();
  const t=armor(win+'llllldala');
  assert.deepEqual([t.gold,t.armor,t.receipt],[6,'mail',1]);
  const armed=await run();
  const u=armed('aaarruaa'+'r'.repeat(17)+'uaaralaaa');
  assert.equal(u.gold,12);
  armed('lllldauala');
  assert.equal(u.equipped,'spear');
  assert.ok(u.items.includes('sword'));
});

test('BUY verifies item and byte price',()=>{
  for(const row of [['BUY','bad',5],['BUY','sword',0],['BUY','sword',256],['BUY','mail',1.5]]){
    const w=structuredClone(adventure);
    w.scripts.smith[0]=row;
    assert.throws(()=>parseProject(JSON.stringify(w)),/商品/);
  }
});

test('shop scrolls across several offers, resets confirmation and resumes after stock',async()=>{
  const w=structuredClone(adventure);
  w.scripts.smith.splice(2,0,['GOODS','shield',2],['GOODS','mail',6],['SAY','またね']);
  const play=await run(parseProject(JSON.stringify(w)));
  const s=play(win+'lllldaualu');
  assert.deepEqual([s.price,s.choice,s.event.pc],[6,0,4]);
  play('pdlap');
  assert.deepEqual([s.gold,s.price,s.choice],[12,6,0]);
  play('dd');
  assert.equal(s.price,3);
  play('la');
  assert.deepEqual([s.gold,s.equipped,s.receipt],[9,'spear',1]);
  play('ua');
  assert.equal(s.dialogue,'またね');
  assert.equal(s.gold,9);
});

test('reject orphan, duplicate and directly targeted GOODS rows',()=>{
  for(const rows of [
    [['GOODS','mail',3]],
    [['BUY','mail',6],['GOODS','mail',3]],
    [['HAS','pass',2],['BUY','sword',8],['GOODS','mail',3]]
  ]){
    const w=structuredClone(adventure);
    w.scripts.smith=[...rows,['END']];
    assert.throws(()=>parseProject(JSON.stringify(w)),/商品|分岐先/);
  }
});

test('consecutive BUY commands still open independent single-item shops',async()=>{
  const w=structuredClone(adventure);
  w.scripts.smith=[['BUY','sword',8],['BUY','shield',2],['END']];
  const play=await run(w);
  const s=play(win+'lllldauald');
  assert.deepEqual([s.price,s.choice],[8,1]);
  play('aa');
  assert.deepEqual([s.price,s.choice,s.gold],[2,0,4]);
  play('laa');
  assert.deepEqual([s.service,s.gold,s.equipped,s.armor],[0,2,'sword','shield']);
});
