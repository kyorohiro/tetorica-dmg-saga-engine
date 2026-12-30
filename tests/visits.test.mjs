import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {office,compareVisits} from '../docs/viewer/visits.mjs';

const issue='通行証を発行しました', check='通行証を確認しました';
const expected={
  A:[[0,1,1,null,1,issue],[1,2,2,null,1,check]],
  B:[[0,3,3,0,1,issue],[1,3,3,1,1,check]]
};
const input='NAAANAANBBBNBB';
function replay(){
  const results=[];
  let visit,first,last;
  for(const action of input){
    if(action==='N'){ visit=undefined; continue; }
    const again=!!visit;
    visit??=office(action);
    const row=visit();
    results.push([row.before,row.actor,row.entry,row.branch,row.after,row.message]);
    assert.deepEqual(results.at(-1),expected[action][Number(again)]);
    if(!again) first=row;
    else {
      assert.equal(compareVisits(first,row),action==='A'?'配置':'会話分岐');
      if(last!==first) assert.equal(compareVisits(last,row),'差なし');
    }
    last=row;
  }
  return results;
}
test("Crossing: placement vs dialogue, repeated visits and fresh starts",()=>{ replay(); });

const cc=process.env.CC || 'cc';
test('Crossing: C and JavaScript agree at every visit',{
  skip:spawnSync(cc,['--version']).error?.code==='ENOENT'?'needs a C compiler':false
},()=>{
  const dir=mkdtempSync(join(tmpdir(),'crossing-'));
  try {
    const bin=join(dir,'visits');
    execFileSync(cc,['-std=c99','-Wall','-Wextra','-Werror','tests/visits.c','-o',bin]);
    const rows=execFileSync(bin,[],{input,encoding:'utf8'}).trim().split('\n').map(line=>JSON.parse(line));
    assert.deepEqual(rows,replay());
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
});
