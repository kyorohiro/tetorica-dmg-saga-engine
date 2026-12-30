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

test('524Aの01:76と状態05を比較し、01:ECから06:DFを経て35個まで歩く',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=3000000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const events=[], transfers=[], changes=[], gains=[];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x2d00,0x1570]);
  const battles=[];
  let terrain,fieldKeys;
  const call=createCpu(a=>{
    if(a===0x3844 || a===0x3887) return 0;
    if(a===0x2cbe) return 0xc9;
    if(a===0x190f){
      battles.push(ram[0xc7f3]);
      return 0xc9;
    }
    const bank=ram[0x2100];
    if(bank===13){
      // 戦闘の結果判定だけを実行し、敵全滅・味方生存とする。
      if(a===0x4000){
        terrain=ram.slice(0xd000,0xe000);
        ram.fill(0,0xd000,0xd800);
        ram[0xd001]=1;
        ram[0xd50a]=255;
      }
      if(a>=0x4000 && a<=0x4002) return [0xc3,0x17,0x42][a-0x4000];
      if(a===0x4157){fieldKeys=ram[0xff89];ram[0xff89]=2;}
      if([0x20,0x550,0x437e,0x1915].includes(a)) return 0xc9;
    }
    if(a===0xf10){
      assert.equal(ram[0xc763],0);
      ram.set(terrain,0xd000);
      terrain=null;
      // 入力を戻し、通常会話に復帰したことを確認する。
      ram[0xff89]=fieldKeys;
      assert.equal(ram[0xff8b],0);
    }
    if(a===0x1bf0) transfers.push(ram[0xc443]*256+ram[0xc442]);
    if(a===0x391d && ram[0xc443]<=1) events.push(ram[0xc443]*256+ram[0xc442]);
    if(skip.has(a) || a===0x28a1 || dialogue.has(a)) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    if(a===0xc2f8) changes.push(v>>4);
    if([0xc2da,0xc2dc,0xc2de].includes(a)) gains.push([(a-0xc2da)/2,v,battles.length]);
    ram[a]=v;
  },bootSP,0,0);
  const inventory=counts=>new Uint8Array([counts.reduce((a,b)=>a+b),
    ...counts.flatMap((n,id)=>[n,n?rom[0x33f80+id]:0])]);
  function walk(path){
    for(const k of path){
      ram[0xff89]={U:64,D:128,L:32,R:16,A:1}[k];
      call(0x1a43);
      ram[0xff89]=0;
      for(let i=0;i<160 && ram[0xc43d];i++) call(0x1a43);
      call(0x1a43);
    }
  }
  function at(m,x,y){
    assert.deepEqual([ram[0xc2a5]+256*ram[0xc2a6],(ram[0xc42c]+5)&255,(ram[0xc42d]+4)&255],[m,x,y]);
  }
  const initial=call.save();
  for(const [recruit,state05,start] of [
    [false,1,'direct'],[true,0,'direct'],[true,1,'direct'],
    [true,1,'approach'],[true,1,'gate']
  ]){
    const from26=start!=='direct';
    ram.fill(0);
    ram[0xff44]=0x90;
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    call.restore(initial);
    battles.length=events.length=changes.length=gains.length=transfers.length=0;
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xc2a0]=0xe4;
    ram[0xc2fd]=0xff;
    ram.fill(255,0xc2b9,0xc2d9);
    // 00:56までの29個。
    const counts=[3,3,3,4,4,3,3,4,0,0,1,0,0,1];
    ram[0xc0a9]=38;
    if(from26){
      const before=counts.slice();
      for(const id of [4,7,10])before[id]--;
      ram.set(inventory(before),0xc2d9);
      ram[0xc2f8]=0x10;
      ram.set([0xfe,0x61],0xc2a5);
      ram.set([0x9e,5],0xc442);
      call(0x391d);
      at(0x5131,32,42);
      for(const [id,path] of [[4,'LLUUUUUURRUUUUUURUUULLUA'],[7,'RRUA'],[10,'LUUA']]){
        if(id===10)assert.equal(ram[0xc2f8],0x10);
        walk(path);
        before[id]++;
        assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(before));
      }
      assert.equal(ram[0xc2f8],0x11);
      walk('UUUUU');
      at(0x4fdf,24,48);
      walk('UUUUUUUUURRRRRRRRRRRRRU');
      at(0x4fdf,37,39);
      assert.deepEqual(events,[0x56,0x52]);
      assert.deepEqual([...ram.slice(0xc304,0xc306),ram[0xc31a]],[2,0x20,13]);
      if(start==='gate'){
        // Keep this perturbation separate from the uninterrupted walk.
        const snapshot=ram.slice(),cpuState=call.save();
        for(let value=0;value<16;value++)for(const adjacent of [0,0x20]){
          ram.set(snapshot);
          call.restore(cpuState);
          events.length=2;
          ram[0xc304]=value;
          ram[0xc305]=adjacent;
          walk('U');
          assert.deepEqual(events,[0x56,0x52,0x52]);
          at(0x4fdf,37,value===2?37:39);
          assert.deepEqual([...ram.slice(0xc304,0xc306),ram[0xc31a]],
            value===2?[0,0,12]:[2,0x20,13]);
        }
        continue;
      }
      walk('U');
      at(0x4fdf,37,37);
      assert.deepEqual([...ram.slice(0xc304,0xc306),ram[0xc31a]],[0,0,12]);
      walk('UUUL'+'U'.repeat(15)+'LUUULLULUUUUUURURRRD');
      at(0x520c,32,8);
      walk('DDDDDRRRDDDRRRRRRRRRRDDDRRRRRRDDDDDDDDRRDD');
      at(0x5221,19,17);
      walk('DDDDDDDRDDRRRRRDDDDDDDDDDDDLLLLLDD');
      at(0x522c,18,41);
      walk('DRRRUUUUUUURUUUUUURRRRRRRUUUURRDDRRRDDDRRDD');
      at(0x523f,14,8);
      walk('DDDDDDRRDDDDDDDRRRRRRRRRRRRRRRDDDDDDDDDDDRRRRDDRRRRRRRRDDRDD');
      assert.deepEqual(events,[0x56,0x52,0x52]);
      assert.deepEqual(transfers,[0x59e,0x5a0,0x5aa,0x5ac,0x6cc,0x6d8,0x6da]);
      assert.equal(ram[0xc2f8],0x11);
      // Only reset observations for comparison with direct entry.
      events.length=changes.length=0;
      transfers.splice(0,6);
    }else{
      ram.set(inventory(counts),0xc2d9);
      ram[0xc2f8]=0x10+state05;
      ram.set([0x3f,0x52],0xc2a5);
      ram.set([0xda,6],0xc442);
      call(0x391d);
    }
    at(0x524a,39,from26?8:7);
    walk('D'.repeat(16)+'RRRRRDDDDDDDDDRRRRR');
    at(0x524a,48,32);
    const bag=new Uint8Array(32).fill(255);
    function check(member,slot){
      assert.deepEqual([ram[0xc2f6]>>4,ram[0xc284]],[member,slot]);
      assert.deepEqual(ram.slice(0xc2b9,0xc2d9),bag);
      assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
    }
    check(0,0);
    if(!recruit){
      walk('RRRRRRRRRRUUUUU');
      at(0x524a,48,27);
      assert.deepEqual([events,changes,battles],[[],[],[]]);
      check(0,0);
      continue;
    }
    walk('A');
    assert.deepEqual(events,[0x176]);
    check(5,0xe5);
    walk('RRRRRRRRRRUUUUU');
    at(0x524a,58,27);
    walk('UA');
    at(0x5150,15,10);
    assert.deepEqual(events,[0x176,0x1ec]);
    assert.deepEqual(changes,[2,3,4,5]);
    assert.deepEqual(gains,[[0,4,1],[1,4,1],[2,4,1]]);
    counts[0]++; counts[1]++; counts[2]++;
    bag.set([0x1e,4]);
    check(0,0xe5);
    walk('DLLLLLDDDDRRRRRDDDDDDDLDDDDDDDDDDDDD');
    at(0x4fdf,36,19);
    walk('DDDDDDDRRRRRRRRRRUUU');
    assert.deepEqual(events,[0x176,0x1ec,0x26]);
    assert.deepEqual(transfers,[0x6da,0x5a5,0x6d2,0x5a2,state05?0x5b5:0x5b4]);
    assert.deepEqual(battles,[0x0b]);
    check(0,0xe5);
    if(!state05){
      at(0x526b,19,8);
      continue;
    }
    at(0x5274,19,8);
    walk('DDDDDDDRRRRRUU');
    at(0x527f,29,4);
    walk('ULLLDLLLLLLLLLLLLDLLLLDDDDDRRDDDDRRRRRRRRRRRRRRRRRUU');
    at(0x528a,6,18);
    walk('UUULLLLUUUUUUUUUUUUUU');
    at(0x529d,3,5);
    walk('UULLDDDDDDDRRRRRRRRRRRRRRURUU');
    at(0x52b6,27,18);
    walk('UUUUUUUULLLLLLLLLLLLLLLLULLLUUUULLLLLLUU');
    at(0x52c9,2,25);
    check(0,0xe5);
    walk('UUUURRRRRRRRRUUUUUUUUUUUUUUUUUUU');
    at(0x52dc,23,20);
    assert.deepEqual(transfers.slice(5),[0x5b9,0x5bd,0x6db,0x6dd,0x6df,0x5c0]);
    for(const [id,path] of [[2,'UUUULLUUUUUUUULUUU'],[5,'DDRDDDDDDDDRRRRRRRUURUUUUU'],[6,'DDDDDDLLLLLLLLLLLUUUU']]){
      walk(path+'A');
      counts[id]++;
      check(0,0xe5);
    }
    assert.equal(ram[0xc2d9],35);
    assert.equal(ram[0xc2f8],0x51);
  }
});
