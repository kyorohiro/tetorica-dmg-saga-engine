import test from 'node:test';
import assert from 'node:assert/strict';
import {adventure} from '../docs/engine/adventure.mjs';
import {start,input} from '../docs/engine/field.mjs';
import {battle} from '../docs/engine/combat.mjs';
import {turnReport} from '../docs/engine/turn.mjs';
import {scene} from '../docs/engine/scene.mjs';

function resolve(w,s){
  const report=turnReport(s.battle,w.combat.ally.name);
  const control=structuredClone(s);
  input(w,control,'action');
  input(w,s,'action',report.observe);
  assert.deepEqual(s,control);
  for(const time of [0,120,640]){
    scene({fillRect(x,y,width,height){
      assert.ok(x>=0&&y>=0&&x+width<=160&&y+height<=144);
    }},{battle:report.before},null,null,null,report,time);
  }
  return report;
}

test('herbs, incoming hits and poison retain their separate HP changes',()=>{
  const w=structuredClone(adventure),s=start(w);
  s.flags.light=true;
  w.combat.enemies[2].moves[0].target='ally';
  s.battle=battle(w,s,0,2);
  Object.assign(s.battle,{hp:7,heal:false,allyPoison:1});
  const report=resolve(w,s);
  assert.match(report.summary(),/あなた 薬草 \+2.*あなた -2.*灯台守 -1.*灯台守 毒 -1/);
  assert.equal(s.battle.hp,7);
});

test('a finishing combination keeps the defeated targets and counts only actual HP lost',()=>{
  const s=start(adventure);
  s.flags.light=true;
  s.equipped='axe';
  s.battle=battle(adventure,s,0,2);
  Object.assign(s.battle,{selected:true,allySelected:true,enemy:3,partnerHp:1});
  const report=resolve(adventure,s);
  assert.equal(s.battle,undefined);
  assert.match(report.summary(),/二段斬り.*火花.*左 潮ガニ -3.*右 小ガニ -1/);
});

test('damage and enemy recovery remain visible in the same turn',()=>{
  const s=start(adventure);
  s.battle=battle(adventure,s,1);
  s.battle.enemy=10;
  const report=resolve(adventure,s);
  assert.match(report.summary(),/岩ガニ -3.*岩ガニ 回復 \+4/);
});

test('victory shows actual capped rewards and both level changes above dialogue',()=>{
  const w=structuredClone(adventure),s=start(w);
  s.flags.light=true;
  s.gold=9998;
  w.combat.enemies[2].xp=25;
  s.battle=battle(w,s,2);
  s.battle.enemy=1;
  resolve(w,s);
  assert.deepEqual(s.victory,{gain:25,from:1,to:3,gold:1,ally:{gain:25,from:1,to:3}});
  assert.equal(s.loot,'shell');
  for(const victory of [s.victory,{gold:0},{gain:255,from:8,to:9},undefined]){
    let bottom=0;
    scene({fillRect(x,y,width,height){
      assert.ok(x>=0&&x+width<=160&&y>=0&&y+height<=100);
      bottom=Math.max(bottom,y+height);
    }},{victory,dialogue:'ありがとう'},null,null,'あいうえおかきく');
    assert.ok(bottom>40);
  }
  input(w,s,'left');
  assert.equal(s.victory,undefined);
  assert.equal(s.loot,undefined);
});
