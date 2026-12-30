import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fixture,keys} from '../tools/ferry_data.mjs';
import {adventure as w} from '../docs/engine/adventure.mjs';
import {input,start} from '../docs/engine/field.mjs';
import {createFerry} from '../docs/engine/wasm.mjs';

test('crossing, loss, retry, counterattack, revisit and return agree with C after each input',async()=>{
  const c=await createFerry(readFileSync('docs/engine/ferry.wasm'),w);
  const s=start(w);
  const actions=[],snapshots=[];
  function play(sequence){
    for(const k of sequence){
      const key=({a:'action',r:'right',l:'left',u:'up',p:'pause',s:'step'})[k];
      input(w,s,key);
      c.send(key);
      actions.push(keys.indexOf(key));
      const b=s.battle;
      snapshots.push([b?.hp??0,b?.enemy??0,b?.turn??0,+!!b?.guard,+!!s.cleared]);
      assert.ok(c.check(s),JSON.stringify([key,s.event,s.battle]));
    }
  }
  play('aaa'+'r'.repeat(19)+'uapaaas');
  assert.equal(s.battle.turn,1);
  play('paa');
  assert.equal(s.battle.hp,0);
  assert.deepEqual(s.flags,{});
  play('aaralaa');
  assert.ok(s.flags.victory);
  assert.ok(!s.flags.light);
  play('aaa');
  assert.equal(s.battle,undefined);
  assert.ok(s.flags.light);
  play('a'+'l'.repeat(19)+'ua');
  assert.ok(s.flags.report);
  assert.ok(!s.cleared);
  play('a');
  assert.ok(s.cleared);
  play('rpa');
  assert.equal(s.x,5);
  const cc=process.env.CC||'cc';
  if(spawnSync(cc,['--version']).error?.code==='ENOENT') return;
  const dir=mkdtempSync(join(tmpdir(),'battle-'));
  try{
    writeFileSync(join(dir,'ferry.h'),fixture(false,w));
    const bin=join(dir,'battle');
    execFileSync(cc,['-std=c99','-DCHECK_BATTLE','-Iengine','-I'+dir,
      'engine/field.c','tests/field_replay.c','-o',bin]);
    const output=execFileSync(bin,[],{input:actions.join('\n'),encoding:'utf8'});
    assert.deepEqual(output.trim().split('\n').map(line=>JSON.parse(line).slice(-5)),snapshots);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
