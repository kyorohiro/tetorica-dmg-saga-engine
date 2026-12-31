import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseProject} from '../docs/engine/project.mjs';
import {analyze} from '../docs/engine/reach.mjs';

const example=name=>parseProject(readFileSync('docs/engine/'+name+'.json','utf8'));

test('all stories allow every target and both outcomes on revisits',()=>{
  for(const name of ['ferry','shore','seed','key']){
    const w=example(name), copy=structuredClone(w);
    const result=analyze(w);
    assert.ok(result.complete);
    assert.deepEqual(result.issues,[]);
    assert.deepEqual(w,copy);
  }
});

test('a bridge requiring the unreachable lighthouse blocks both exits and the keeper',()=>{
  const w=example('ferry');
  w.state.bridge='light';
  const {issues}=analyze(w);
  assert.deepEqual(issues.filter(t=>t.kind==='map').map(t=>t.map),['cape']);
  assert.deepEqual(issues.filter(t=>t.kind==='exit').map(t=>[t.map,t.x,t.y]),[['river',15,5],['cape',0,5]]);
  assert.deepEqual(issues.filter(t=>t.kind==='npc').map(t=>t.script),['keeper']);
  assert.deepEqual(issues.filter(t=>t.kind==='branch').map(t=>[t.script,t.pc,t.outcome]),
    [['guard',5,'never'],['keeper',0,'unvisited']]);
});

test('a seed granted before the bridge opens makes a later seed check always true',()=>{
  const w=example('seed');
  w.scripts.grower[0]=['HAS','seed',4];
  assert.ok(analyze(w).issues.some(t=>t.script==='grower'&&t.pc===0&&t.outcome==='always'));
});

test('exits are interactions, not floor, even if two exits use the same script',()=>{
  const w=example('seed'), m=w.maps.garden;
  m.rows=Array(10).fill('TTTTTTTTTTTTTTTT');
  m.rows[5]='TTTTT.>..>TTTTTT';
  m.npcs=[];
  m.exit='gate';
  w.scripts={gate:[['END']]};
  assert.deepEqual(analyze(w).issues.map(t=>t.x),[9]);
  w.scripts.gate=[['WARP','garden',7,5],['SAY','あ'],['END']];
  assert.deepEqual(analyze(w).issues,[]);
});

test('partial searches never report unvisited targets as impossible',()=>{
  for(const options of [{maxSteps:1},{maxStates:1}]){
    const report=analyze(example('shore'),options);
    assert.equal(report.complete,false);
    assert.deepEqual(report.issues,[]);
  }
});

test('a purchase can open a bridge and change a later HAS in the same event',()=>{
  const w=example('ferry');
  w.combat={hp:9,attack:3,reward:8,enemies:[{name:'敵',kana:'てき',hp:1,moves:[{cue:'つめ',damage:1,counter:false}]}]};
  w.state.items.token='しるし';
  w.scripts.guard=[['BUY','token',1],['GOODS','pass',4],['HAS','pass',4],['SAY','またね'],['END']];
  const report=analyze(parseProject(JSON.stringify(w)));
  assert.ok(report.complete);
  assert.ok(!report.issues.some(t=>t.kind==='map'||t.script==='guard'));
});

test('flower drops can open a bridge only if the flowers are reachable',()=>{
  const w=example('ferry');
  w.combat={hp:8,attack:2,enemies:[{name:'敵',kana:'てき',hp:1,drop:'pass',
    moves:[{cue:'つめ',damage:1,counter:false}]}]};
  const river=w.maps.river;
  river.encounter={enemy:0,chance:100};
  w.scripts.guard=[['END']];
  river.rows=river.rows.map(row=>row.replaceAll('f','.'));
  const blocked=()=>analyze(parseProject(JSON.stringify(w))).issues.some(t=>t.kind==='map'&&t.map==='cape');
  assert.ok(blocked());
  river.rows[5]=river.rows[5].slice(0,6)+'f'+river.rows[5].slice(7);
  assert.ok(!blocked());
});
