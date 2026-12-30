import test from 'node:test';
import assert from 'node:assert/strict';
import {ferry} from '../docs/engine/ferry.mjs';
import {parseProject} from '../docs/engine/project.mjs';
import {paintTile,spliceCommand} from '../docs/engine/editing.mjs';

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
