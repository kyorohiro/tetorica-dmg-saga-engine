import test from 'node:test';
import assert from 'node:assert/strict';
import {ferry} from '../docs/engine/ferry.mjs';
import {parseProject} from '../docs/engine/project.mjs';
import {paintTile,spliceCommand,addMap,removeMap,connect,addState,removeState,removeScript} from '../docs/engine/editing.mjs';

test('building placement is atomic and removing a corner clears the whole footprint',()=>{
  const w=structuredClone(ferry);
  assert.throws(()=>paintTile(w,'river',4,4,'H'));
  assert.throws(()=>paintTile(w,'river',14,1,'L'));
  assert.throws(()=>paintTile(w,'river',5,5,'T'));
  assert.deepEqual(w,ferry);
  paintTile(w,'river',3,3,'f');
  assert.equal(w.maps.river.rows[2].slice(2,4),'..');
  assert.equal(w.maps.river.rows[3].slice(2,4),'.f');
  paintTile(w,'river',2,2,'L');
  assert.equal(w.maps.river.rows[4].slice(2,4),'LL');
  assert.throws(()=>paintTile(w,'river',2,5,'L'));
  parseProject(JSON.stringify(w));
});

test('inserting and deleting dialogue preserves both branch targets',()=>{
  const code=structuredClone(ferry.scripts.guard);
  spliceCommand(code,5,true);
  assert.equal(code[0][2],6);
  assert.equal(code[6][2],9);
  spliceCommand(code,5,false);
  assert.deepEqual(code,ferry.scripts.guard);
  spliceCommand(code,8,false);
  assert.equal(code[5][2],8);
  assert.throws(()=>spliceCommand(code,code.length-1,false));
});

test('new maps fill unused IDs and protect start, WARP and hint references',()=>{
  const w=structuredClone(ferry);
  assert.throws(()=>removeMap(w,'river'),/開始地点.*west PC 0/);
  assert.throws(()=>removeMap(w,'cape'),/east PC 0.*hints/);
  assert.deepEqual(w,ferry);
  const id=addMap(w);
  assert.equal(id,'map1');
  assert.equal(w.maps[id].rows.join(''),'.'.repeat(160));
  while(Object.keys(w.maps).length<16) addMap(w);
  assert.throws(()=>addMap(w),/16/);
  removeMap(w,id);
  assert.equal(addMap(w),id);
  parseProject(JSON.stringify(w));
});

test('changing a copied exit preserves the original event and the other direction',()=>{
  const w=structuredClone(ferry),copy=addMap(w,'river');
  w.maps[copy].npc.name='案内人';
  paintTile(w,copy,1,5,'<');
  const id=connect(w,copy,'>','river',5,5);
  assert.deepEqual(w.maps[copy].exits,{'<':'east','>':id});
  assert.deepEqual(w.maps.river,ferry.maps.river);
  assert.deepEqual(w.scripts.east,ferry.scripts.east);
  assert.deepEqual(w.scripts[id],[['WARP','river',5,5],['END']]);
  assert.equal(connect(w,copy,'>','cape',1,5),id);
  parseProject(JSON.stringify(w));
});

test('reject blocked arrivals, preserve conditional scripts and enforce event budget',()=>{
  const w=structuredClone(ferry);
  assert.throws(()=>connect(w,'river','>','cape',10,4));
  assert.throws(()=>connect(w,'river','>','river',8,5));
  assert.deepEqual(w,ferry);
  w.scripts.east.unshift(['SET','light']);
  const old=structuredClone(w.scripts.east);
  assert.notEqual(connect(w,'river','>','river',5,5),'east');
  assert.deepEqual(w.scripts.east,old);
  for(let i=0;Object.keys(w.scripts).length<16;i++) w.scripts['extra'+i]=[['END']];
  const copy=addMap(w,'river');
  assert.throws(()=>connect(w,copy,'>','river',5,5),/16/);
  parseProject(JSON.stringify(w));
});

test('item and flag IDs share capacity and protect all references',()=>{
  const w=structuredClone(ferry);
  w.state.flags.item1='先約';
  assert.equal(addState(w,'items'),'item2');
  assert.throws(()=>removeState(w,'items','pass'),/橋.*案内文.*HAS.*GIVE/);
  assert.throws(()=>removeState(w,'flags','light'),/灯台.*案内文.*IF.*SET/);
  w.scripts.unused=[['GIVE','item2'],['END']];
  assert.throws(()=>removeState(w,'items','item2'),/unused PC 0/);
  removeScript(w,'unused');
  removeState(w,'items','item2');
  for(let i=0;i<12;i++) addState(w,'flags');
  assert.throws(()=>addState(w,'items'),/16/);
  assert.deepEqual(parseProject(JSON.stringify(w)),w);
});

test('used events are protected and stale exits are unbound on removal',()=>{
  const w=structuredClone(ferry);
  for(const id of ['guard','east']) assert.throws(()=>removeScript(w,id),/使用中/);
  w.maps.river.rows=w.maps.river.rows.map(r=>r.replaceAll('>','.'));
  removeScript(w,'east');
  assert.deepEqual(parseProject(JSON.stringify(w)),w);
});
