import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {baseline} from '../docs/viewer/maps.mjs';
import {scriptEntry} from '../docs/viewer/movement.mjs';
import {dialogue} from '../docs/viewer/dialogue.mjs';

const file='w/roms/SaGa2.gb';
test('会話の入口から戦闘開始までの深さ',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  // 表の直後を先頭会話と仮定。00:70 は通常の表引きを通らない。
  const roots=[];
  for(const type of [0,1]){
    const first=scriptEntry(rom,type,0);
    assert.equal(first.pc,type?0x4222:0x415c);
    for(let i=0;i<(first.pc-0x4000)/2;i++){
      const root=type*256+i;
      if(root!==0x70)roots.push(root);
    }
  }
  const transfers=new Map();
  const ends={},battles={},deep=new Set(),stops=new Set();
  assert.equal(roots.length,446);
  const bytes=Array.from({length:256},(_,i)=>i);
  const hex=n=>n.toString(16);
  for(const root of roots){
    const entry=scriptEntry(rom,root>>8,root&255);
    assert.equal(entry.kind,'script');
    function visit(state,answers,known){
      assert.ok(answers.length<32);
      const {steps,end}=dialogue(rom,entry,state,answers);
      // 初めて比較する状態だけ初期値を分岐し、途中の書き換えも含めて入口から再実行。
      const condition=steps.find(s=>s.op===0x15&&!known.includes(s.id));
      if(condition){
        const id=condition.id;
        for(let i=0;i<16;i++){
          const next=state.slice();
          next[id]=i;
          visit(next,answers,[...known,id]);
        }
        return;
      }
      const last=steps.at(-1);
      const t=last.threshold;
      const options={choice:[0,1],search:[0,1],creation:[0],selection:[...Array(17).keys(),255],
        counter:last.op===0x44?[t,t^1]:bytes}[end];
      if(options){
        for(const answer of options)visit(state,[...answers,answer],known);
        return;
      }
      ends[end]=(ends[end]??0)+1;
      if(end==='finished')return;
      if(end==='exception'){
        assert.deepEqual([last.bank,last.op,last.type],[10,0x19,13]);
        const key=[root,last.pc,last.event].map(hex).join(' ');
        transfers.set(key,(transfers.get(key)??0)+1);
      }
      if(end!=='battle'){
        stops.add([end,hex(root),hex(last.pc)].join(' '));
        return;
      }
      const frames=[];
      for(const s of steps){
        // 命令4Bの文章も復帰するが、退避先はCPUのSP。
        if(s.op===0x4b)frames.push(null);
        if(s.op===0x19&&(s.type<4||s.notification))frames.push(s);
        if(s.resume)assert.notEqual(frames.pop(),undefined);
      }
      const calls=frames.filter(Boolean);
      const depth=1+calls.length;
      battles[depth]=(battles[depth]??0)+1;
      if(depth===2){
        const [call]=calls;
        assert.ok(call.type<4);
        deep.add([root,call.pc,call.type*256+call.event,last.pc,last.encounter].map(hex).join(' '));
      }
    }
    visit(new Uint8Array(32),[],[]);
  }
  assert.deepEqual(ends,{finished:20856,battle:375,exception:258,unsupported:5,restart:1});
  assert.deepEqual(transfers,new Map([
    ['3 7d93 9e',1],['3 781a 9f',255],['1e9 781a 9f',1],['207 7d93 9e',1]
  ]));
  assert.deepEqual(battles,{1:350,2:25});
  assert.deepEqual(deep,new Set([
    '9 4746 198 5e98 88','3c 5357 1d0 66bc dc','41 53b1 1e4 70b2 5','42 53ec ad 686e 0'
  ]));
  assert.deepEqual(stops,new Set([
    'exception 3 7d93','exception 3 781a','exception 1e9 781a','exception 207 7d93',
    'unsupported 102 423f','unsupported 106 4280','unsupported 107 4287',
    'unsupported 124 44fc','unsupported 132 44fc','restart 1e8 7818'
  ]));
});
