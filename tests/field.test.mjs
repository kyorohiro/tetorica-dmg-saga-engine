import test from 'node:test';
import assert from 'node:assert/strict';
import {ferry} from '../docs/engine/ferry.mjs';
import {start,input,tileAt,firstDifference} from '../docs/engine/field.mjs';

function setup(){
  const s=start(ferry);
  return [s,(...keys)=>keys.forEach(k=>input(ferry,s,k))];
}
const repeat=(key,n)=>Array(n).fill(key);
test('closed crossing, bounds and NPC block movement but allow turning',()=>{
  const [s,run]=setup();
  run('up',...repeat('left',10),...repeat('right',12));
  assert.deepEqual([s.x,s.y,s.map],[7,5,'river']);
  assert.equal(tileAt(ferry,s,8,5),'~');
  run('action');
  assert.equal(s.event,null);
});
test('walk across, light the beacon and return without a second pass',()=>{
  const [s,run]=setup();
  run('action','right');
  assert.equal(s.x,5);
  assert.deepEqual(s.items,[]);
  run('action','action');
  assert.equal(tileAt(ferry,s,8,5),'=');
  run(...repeat('right',19),'up','action');
  assert.equal(s.map,'cape');
  assert.equal(s.flags.light,true);
  run('action',...repeat('left',19),'up','action');
  assert.deepEqual(s.visits,{river:2,cape:1});
  assert.match(s.dialogue,/かくにん/);
  assert.deepEqual(s.trace.slice(0,4).map(t=>t.pc),[9,8,5,0]);
  assert.equal(s.flags.report,true);
  assert.deepEqual(s.items,['pass']);
  assert.deepEqual(start(ferry).items,[]);
});
test('step executes exactly one instruction, resume respects dialogue',()=>{
  const [s,run]=setup();
  run('pause','action','step','step','action','left');
  assert.equal(s.trace.length,2);
  assert.equal(s.x,5);
  assert.ok(s.dialogue);
  run('step');
  assert.equal(s.trace[0].op,'GIVE');
  assert.equal(s.dialogue,null);
  run('pause');
  assert.equal(s.trace[0].op,'SAY');
  run('action');
  const [other,normal]=setup();
  normal('action','action','action');
  assert.deepEqual(s,other);
});
test('talking twice before departure checks the pass without a second GIVE',()=>{
  const [s,run]=setup();
  run('action','action','action','action');
  assert.deepEqual(s.trace.slice(0,3).map(t=>t.pc),[6,5,0]);
  assert.equal(s.trace.filter(t=>t.op==='GIVE').length,1);
  assert.equal(s.flags.report,undefined);
});

test('retain first divergence across log eviction, repeated talks and reset',()=>{
  const [s,run]=setup();
  run('action','action','action','action','action');
  assert.equal(s.comparisons['river/5,4'].latest,undefined);
  run(...repeat('right',19),'up','action','action',...repeat('left',19),'up','pause','action');
  assert.equal(firstDifference(s.comparisons['river/5,4']),null);
  run('step');
  const expected={
    before:{pc:0,op:'HAS',key:'pass',value:0,next:1},
    after:{pc:0,op:'HAS',key:'pass',value:1,next:5}
  };
  assert.deepEqual(firstDifference(s.comparisons['river/5,4']),expected);
  run('pause','action',...repeat('action',6));
  assert.equal(s.trace.length,10);
  assert.deepEqual(firstDifference(s.comparisons['river/5,4']),expected);
  assert.deepEqual(start(ferry).comparisons,{});
});
