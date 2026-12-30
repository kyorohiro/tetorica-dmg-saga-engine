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

test('SM83 で05:4Cから状態06の全16値を比較し、01:86経由で05:4Eに入り番号00を取得',local,async()=>{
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
    if(a===0xc2f9) changes.push(v>>4);
    if(a>=0xc2da && a<0xc2ea && !(a&1)) gains.push([(a-0xc2da)/2,v,battles.length]);
    ram[a]=v;
  },bootSP,0,0);
  const inventory=counts=>new Uint8Array([counts.reduce((a,b)=>a+b),
    ...counts.flatMap((n,id)=>[n,n?rom[0x33f80+id]:0])]);
  const initial=call.save();
  const trials=Array.from({length:16},(_,state)=>({state,visit:false}));
  trials.push({state:0,visit:true},{state:1,visit:true});
  for(const {state,visit} of trials){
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
    ram[0xc2f9]=state<<4;
    const initialCounts=[4,4,5,4,4,4,5,4,0,0,1,0,0,1];
    ram.set(inventory(initialCounts),0xc2d9);
    ram[0xc0a9]=38;
    ram.set([0xfe,0x61],0xc2a5);
    const pos=()=>[ram[0xc2a5]+256*ram[0xc2a6],(ram[0xc42c]+5)&255,(ram[0xc42d]+4)&255];
    function walk(path){
      for(const c of path){
        ram[0xff89]={U:64,D:128,L:32,R:16,A:1}[c];
        call(0x1a43);
        ram[0xff89]=0;
        for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
        call(0x1a43);
      }
    }
    ram.set([0x4c,5],0xc442);
    call(0x391d);
    assert.deepEqual(pos(),[0x53ac,14,10]);
    const moves=[0x54c], talks=[], states=[];
    if(visit){
      walk('UUU');
      assert.deepEqual(pos(),[0x53ac,28,11]);
      walk('A');
      assert.deepEqual(events,[0x29]);
      assert.equal(ram[0xc2f9],0x20);
      walk('DDD');
      assert.deepEqual(pos(),[0x53ac,14,10]);
      moves.push(0x5ce,0x54c);
      talks.push(0x29);
      states.push(2);
    }
    walk('LLLLLLLLLUUUUUURRURRRDDD');
    assert.deepEqual(pos(),[0x53ec,14,9]);
    walk('DDDDDDD');
    assert.deepEqual(pos(),[0x541f,14,14]);
    walk('DDLLLULLUUUUURUU');
    assert.deepEqual(pos(),[0x541f,45,7]);
    moves.push(0x5d0,0x5d4,0x5d6);
    assert.deepEqual(transfers,moves);
    assert.equal(ram[0xc2f9]>>4,visit?2:state);
    walk('UA');
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(initialCounts));
    if(!visit && state!==2){
      assert.deepEqual(pos(),[0x541f,45,6]);
      assert.deepEqual(events,[]);
      assert.deepEqual(transfers,moves);
      assert.deepEqual(changes,[]);
      continue;
    }
    assert.deepEqual(pos(),[0x54f7,44,3]);
    assert.deepEqual(events,[...talks,0x186]);
    assert.deepEqual(changes,[...states,3]);
    walk('DDDDDRD');
    assert.deepEqual(pos(),[0x54f7,45,9]);
    assert.deepEqual(transfers,[...moves,0x550,0x573]);
    walk('D');
    assert.deepEqual(transfers,[...moves,0x550,0x573,0x54e]);
    assert.deepEqual(pos(),[0x54a2,10,10]);
    assert.deepEqual([ram[0xc2f8],ram[0xc2f9],ram[0xc2fd]],[0x60,0x30,0xff]);
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(initialCounts));
    walk('LDDDDDRRRDRRUU');
    assert.deepEqual(pos(),[0x54a2,14,15]);
    walk('A');
    assert.deepEqual(events,[...talks,0x186,0x194]);
    assert.deepEqual(changes,[...states,3,4]);
    assert.deepEqual(battles,[9]);
    assert.deepEqual(gains,[[0,5,1]]);
    initialCounts[0]++;
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(initialCounts));
  }
});
