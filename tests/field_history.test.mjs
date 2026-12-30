import test from 'node:test';
import assert from 'node:assert/strict';
import {editHistory} from '../docs/engine/history.mjs';

test('one focused text edit is a step and navigation preserves redo',()=>{
  const draft={name:''},h=editHistory(draft),field={};
  for(const name of ['a','ab','abc']){
    draft.name=name;
    h.record(draft,'map1','map1',field);
  }
  assert.deepEqual(h.move(false),{draft:{name:''},view:'map1'});
  assert.equal(h.canUndo,false);
  h.record({name:''},'map1','map2');
  assert.deepEqual(h.move(true),{draft:{name:'abc'},view:'map1'});
  h.move(false);
  h.record({name:'d'},'map2','map3',field);
  assert.equal(h.canRedo,false);
  assert.equal(h.move(false).view,'map2');
  assert.equal(h.move(true).view,'map3');
});

test('history bounds, focus changes and returning to original value',()=>{
  const h=editHistory({n:0},2),field={};
  for(const n of [1,0]) h.record({n},0,0,field);
  assert.equal(h.canUndo,false);
  for(const n of [1,2,3]){
    h.split();
    h.record({n},0,0,field);
  }
  assert.equal(h.move(false).draft.n,2);
  assert.equal(h.move(false).draft.n,1);
  assert.equal(h.move(false),undefined);
});
