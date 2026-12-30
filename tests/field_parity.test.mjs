import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ferry} from '../docs/engine/ferry.mjs';
import {start,input} from '../docs/engine/field.mjs';

import {keys,id,maps,bits,scripts,fixture} from '../tools/ferry_data.mjs';

const mask=names=>names.reduce((m,k)=>m|(1<<id(bits,k)),0);
function snapshot(s){
  return [id(maps,s.map),s.x,s.y,id(keys,s.facing),mask(s.items),mask(Object.keys(s.flags)),
    ...maps.map(m=>s.visits[m]??0),+s.paused,+!!s.dialogue,s.event?id(scripts,s.event.script):-1,s.event?.pc??-1,
    s.trace.map(t=>[id(scripts,t.script),t.pc,t.next??-1])];
}

const right=Array(19).fill('right'), left=Array(19).fill('left');
const route=['action','action','action',...right,'up','action','action',...left,'up','action','action'];
const scenarios=[
  ['up',...left,...right,'down','action','reset'],
  [...route,'action','action',...right,'up','action','action',...left,'up','action','reset'],
  ['pause','action','step','step','right','action','step','pause','action',...route.slice(3),'reset'],
  ['pause','action',...Array(5).fill('step'),...right.slice(0,10),'step','step',...right.slice(10),
    'up','action','step','step','step','step',...left.slice(0,10),'step','step',...left.slice(10),
    'up','action',...Array(5).fill('step')]
];
const cc=process.env.CC||'cc';
test('C99 and JS ferry: identical field state and instruction PCs after every input',{
  skip:spawnSync(cc,['--version']).error?.code==='ENOENT'?'needs a C compiler':false
},()=>{
  const dir=mkdtempSync(join(tmpdir(),'field-'));
  try {
    writeFileSync(join(dir,'ferry.h'),fixture());
    const bin=join(dir,'field');
    execFileSync(cc,['-std=c99','-Wall','-Wextra','-Werror','-Iengine','-I'+dir,
      'engine/field.c','tests/field_replay.c','-o',bin]);
    const actions=scenarios.flat();
    const commands=actions.map(k=>k==='reset'?-1:id(keys,k)).join('\n');
    const rows=execFileSync(bin,[],{input:commands,encoding:'utf8'}).trim().split('\n').map(line=>JSON.parse(line));
    assert.equal(rows.length,actions.length);
    // The final route pauses before talking. Every Step must execute one known PC.
    const expected=[
      ['guard',0,1],['guard',1,2],['guard',2,3],['guard',3,4],['guard',4,-1],
      ['east',0,1],['east',1,-1],
      ['keeper',0,1],['keeper',1,2],['keeper',2,3],['keeper',3,-1],
      ['west',0,1],['west',1,-1],
      ['guard',0,5],['guard',5,8],['guard',8,9],['guard',9,10],['guard',10,-1]
    ];
    const finalRoute=actions.length-scenarios.at(-1).length;
    let step=0;
    let state=start(ferry);
    actions.forEach((k,i)=>{
      if(k==='reset') state=start(ferry);
      else input(ferry,state,k);
      const js=snapshot(state);
      assert.deepEqual(rows[i],js,'input '+i+' '+k);
      if(i>=finalRoute && k==='step'){
        for(const frame of [js,rows[i]]){
          const [script,pc,next]=frame.at(-1)[0];
          assert.deepEqual([scripts[script],pc,next],expected[step]);
        }
        step++;
      }
    });
    assert.equal(step,expected.length);
    assert.equal(state.flags.report,true);
    assert.deepEqual(state.visits,{river:2,cape:1});
  } finally {rmSync(dir,{recursive:true,force:true});}
});
