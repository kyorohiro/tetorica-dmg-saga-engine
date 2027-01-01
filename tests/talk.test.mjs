import test from 'node:test';
import assert from 'node:assert/strict';
import {interruptedWalk,advanceWalk,advanceTalk,reserveTalk,requestTalk,openingInput,sampleInput,GLYPH,WAIT,POLL,ACCEPT,RETURN} from '../docs/reference/talk.mjs';
import {nativeWalk,nativeTalk} from './talk-helper.mjs';

test('Talk: match the front actor and substitute the selected name before timing the page',t=>{
  const field={player:{x:2,y:4},actors:[{x:2,y:5,number:7,type:1,event:8}]};
  const event={source:'NPC',index:7,type:1,number:8,page:{partyIndex:1,text:'!'}};
  const names=['a','bc'];
  assert.equal(reserveTalk(field,[{...event,index:2}],names),undefined);
  field.player.y=3;
  assert.equal(reserveTalk(field,[event],names),undefined);
  field.player.y=4;
  const talk=reserveTalk(field,[event],names);
  assert.equal(talk.glyphs.join(''),'bc!');
  const keys=[0,0,0,0,1,1,1,1,0,0,2,2,0,0,0,0,0];
  const expected=[0,0,0,0,GLYPH,GLYPH,GLYPH|WAIT,0,0,POLL,POLL|ACCEPT,0,0,0,0,RETURN,0];
  assert.deepEqual(keys.map(k=>advanceTalk(talk,k)),expected);
  assert.deepEqual(nativeTalk(t)(3,keys),expected);
});

test('Opening input: reject isolated presses and repeat A after 30 polls',t=>{
  const native=nativeTalk(t);
  for(const [raw,first] of [[Array(40).fill(1),35],[[0,0,0,0,0,1,0,1,0],-1],[[0,0,0,0,0,1,1,0],7]]){
    const state=openingInput();
    const requests=raw.map(value=>requestTalk(state,sampleInput(state,value)));
    assert.equal(requests.indexOf(true),first);
    assert.equal(native(16,raw,6,0,true).indexOf(32),first);
  }
});

test('Talk: one interrupted tile step reserves its target through the final pixel',t=>{
  const native=nativeWalk(t);
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const origin={x:12,y:18};
    const seed=interruptedWalk(origin,{dx:15*dx,dy:15*dy});
    const w={...seed};
    advanceWalk(w,false);
    advanceWalk(w,true);
    assert.deepEqual([w.x,w.y,w.dx,w.dy],[12,18,16*dx,16*dy]);
    advanceWalk(w,false);
    assert.deepEqual([w.x,w.y,w.dx,w.dy],[12+dx,18+dy,0,0]);
    const keys=Array.from({length:40},(_,i)=>Number(i<4||i>=20&&i<24));
    const trace=native(seed,1,keys);
    assert.deepEqual(trace.subarray(0,7),Buffer.from([12,18,16*dx,16*dy,w.x,w.y,1]));
    assert.deepEqual(trace.subarray(-7),Buffer.from([w.x,w.y,0,0,w.x,w.y,0]));
  }
  for(const [dx,dy] of [[0,0],[1,-1],[0,17],[-17,0]])
    assert.equal(interruptedWalk({x:0,y:0},{dx,dy}),undefined);
});
