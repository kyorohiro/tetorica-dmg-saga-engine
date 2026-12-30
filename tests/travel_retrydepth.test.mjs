import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

test('SM83 門番の戦闘DCで敗北後、再戦勝利なら会話へ復帰し、辞退なら再起動する',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8').replace('budget=100000;', 'budget=3000000;');
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const r=new Uint8Array(65536);
  // travel_special と同様に描画・待機や戦闘準備などを省略。
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178,0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570,0x2d00,
    0x190f,0x28fd,0x2fb1,0x2cbe,0x28a1]);
  const trace=[],writes=[];
  let attempts,answer,inputs;
  const restarted=Symbol('restarted');
  const position=()=>[r[0xc2a5]+256*r[0xc2a6],r[0xc42c]+5,r[0xc42d]+4,...r.slice(0xc45c,0xc460)];
  const boot=[];
  const temporary=[0x5fc9,21,29,0x24,0x5f,30,14];
  let frames,count;
  const call=createCpu(pc=>{
    const bank=r[0x2100];
    const pos=r[0xffa2]+256*r[0xffa3];
    const depth=r[0xc77d];
    if([0x86a,0x8b9,0xf10,0x1d0d,0x1490].includes(pc) ||
       (pc===0x710 && depth===5 && pos===0x677e)){
      assert.equal(r[0xc779]+256*r[0xc77a],0xcca0+4*depth);
      trace.push([pc,depth,pos]);
      if(pc===0x710)assert.equal(bank,11);
      if(pc===0xf10)assert.deepEqual([r[0xff8b],r[0xc763]],[0,2-attempts]);
      if(pc===0x1d0d)assert.deepEqual([r[0xc443],r[0xc442]],[13,r[0xc2a1]?0x9f:0x9e]);
    }
    if(pc===0xf10 && attempts===1)frames=r.slice(0xcca0,0xcca8);
    if(pc===0x1490){
      assert.deepEqual(position(),temporary);
      assert.deepEqual(r.slice(0xcca0,0xcca8),frames);
    }
    // 二択の描画を省き、18D5 で入力値だけを返す。
    if([0x14e3,0x4a6,0x1518].includes(pc))return 0xc9;
    if(pc===0x1498)return 0;
    if(pc===0x18d5)return 0x3e;
    if(pc===0x18d6){inputs++;return answer;}
    if(pc===0x18d7)return 0xc9;
    if([0x200,0x23b,0x26a].includes(pc)){
      boot.push([pc,depth,r[0xc779]+256*r[0xc77a],writes.length]);
      if(pc===0x200){
        assert.deepEqual(position(),temporary);
        assert.deepEqual(r.slice(0xcca0,0xcca8),frames);
        assert.equal(r[0xc2a1],count);
      }else{
        assert.ok(r.subarray(0xcca0,0xcd00).every(v=>v===0));
        assert.ok(r.subarray(0xc45c,0xc460).every(v=>v===0));
      }
      if(pc===0x26a)throw restarted;
    }
    // 初戦は敵だけ、再戦は味方だけ生存させて終了判定へ。
    if(bank===13){
      if(pc===0x4000){
        r.fill(0,0xd000,0xd800);
        r[attempts++?0xd001:0xd501]=1;
        r[0xd50a]=255;
      }
      if(pc>=0x4000 && pc<=0x4002) return [0xc3,0x17,0x42][pc-0x4000];
      // 4152 を丸ごと省くと FF8B が残り、00:03 の表引きが変わる。
      if(pc===0x4157)r[0xff89]=2;
      if(pc===0x4160)r[0xff89]=0;
      if([0x20,0x550,0x437e].includes(pc)) return 0xc9;
    }
    if(pc===0x3844 || pc===0x3887) return 0;
    if(skip.has(pc)) return 0xc9;
    if(pc<0x4000) return rom[pc];
    if(pc<0x8000) return rom[(bank-1)*0x4000+pc];
    return r[pc];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    if(a>=0xcca0&&a<0xcd00)writes.push(a-0xcca0);
    r[a]=v;
  },bootSP,0,0);
  r[0xff88]=r[0x2100]=7;
  r.set([0xcb,0,0xc9],0xc0e9);
  seedDialogueStack(r);
  r[0xc2a0]=0xe4;
  r[0xff44]=0x90;
  r.set(rom.subarray(0xe6,0xef),0xc0e0);
  r[0xc2f6]=0x90;
  r.set([0x24,0x5f],0xc2a5);
  r.set([25,10,80,64],0xc42c);
  const initial=r.slice(),base=call.save();
  base.registers.set([0,0x3c],2);
  for(count of [0,1,255])for(answer of [0,1]){
    r.set(initial);call.restore(base);
    boot.length=inputs=attempts=trace.length=writes.length=0;
    r[0xc2a1]=count;
    if(answer)assert.throws(()=>call(0x819),e=>e===restarted);
    else call(0x819);
    assert.equal(inputs,1);
    assert.deepEqual(boot,answer?[[0x200,2,0xcca8,31],[0x23b,0,0,127],[0x26a,0,0xcca0,127]]:[]);
    if(!answer)assert.deepEqual(position(),[0x5f24,30,14,0,0,30,14]);
    assert.equal(attempts,answer?1:2);
    const retry=count?0x46d5:0x46d9;
    const choice=count?0x7826:0x7e82;
    // 086A は退避直前、08B9 は復元直後。0710 は 00:A6 の先頭。
    assert.deepEqual(trace,[
      [0x86a,0,0],[0x86a,1,0x535a],[0xf10,2,0x66be],
      [0x86a,2,0x66be],[0x86a,3,retry],[0x1d0d,4,count?0x781d:0x7d96],
      [0x86a,4,choice],[0x710,5,0x677e],[0x8b9,4,choice],
      [0x8b9,3,retry],[0x8b9,2,0x66be],[0x1490,2,0x66be],
      ...(answer?[]:[[0xf10,2,0x66be],[0x8b9,1,0x535a],[0x8b9,0,0]])
    ]);
    const range=(start,n)=>Array.from({length:n},(_,i)=>start+i);
    assert.deepEqual(writes,[...range(0,19),...range(8,12),...(answer?range(0,96):range(8,11))]);
  }
});
