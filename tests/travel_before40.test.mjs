import {route42} from './route_42.mjs';
import {route40} from './route_40.mjs';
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

test('SM83 で状態06の4戦と52DCの3箱の全組合せで門47〜49を検査',local,async()=>{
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
  let keys=null;
  const arrivals=[];
  const call=createCpu(a=>{
    if(keys){
      // 二択と曲選択の入力だけをポーリングごとに供給する。
      if(a===0x68f)ram[0xff89]=0;
      if([0xa4,0x10,0x18,0x1a9,0x1ad].includes(a)) return 0xc9;
      if(a===0x1a7)return 0x3e;
      if(a===0x1a8){assert.ok(keys.length);return keys.shift();}
    }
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
    if(a===0x1bf0) arrivals.push(ram[0xc443]*256+ram[0xc442]);
    if(a===0x1ad9) transfers.push(ram[0xc443]*256+ram[0xc442]);
    if(a===0x391d && ram[0xc443]<=1) events.push(ram[0xc443]*256+ram[0xc442]);
    if(skip.has(a) || a===0x28a1 || dialogue.has(a)) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100 || (keys && a>=0x9800 && a<0xa000));
    if(a===0xc2f9) changes.push(v>>4);
    if(a>=0xc2da && a<0xc2ea && !(a&1)) gains.push([(a-0xc2da)/2,v,battles.length]);
    ram[a]=v;
  },bootSP,0,0);
  const inventory=counts=>new Uint8Array([counts.reduce((a,b)=>a+b),
    ...counts.flatMap((n,id)=>[n,n?rom[0x33f80+id]:0])]);
  const initial=call.save();
  function reset(state,initialCounts){
    ram.fill(0);
    ram[0xff44]=0x90;
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    call.restore(initial);
    battles.length=events.length=changes.length=gains.length=transfers.length=0;
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    // 00:0262 初期化値。C800 は選曲中に上書きされる。
    seedDialogueStack(ram);
    ram[0xc2a0]=0xe4;
    ram[0xc2fd]=0xff;
    ram.fill(255,0xc2b9,0xc2d9);
    ram[0xc2f9]=state<<4;

    ram.set(inventory(initialCounts),0xc2d9);
    ram[0xc0a9]=38;
    ram.set([0xfe,0x61],0xc2a5);
  }
  for(const state of [0,1,2,3,4]){
    reset(state,[4,4,5,4,4,4,5,4,0,0,1,0,0,1]);
    const counts=route40({ram,call,events,inventory});
    const omit=Number(state===4);
    assert.deepEqual(events,[0x194,0x193,0x192,0x191,0x190,0x32,4,4,4,4,0x48].slice(omit));
    assert.deepEqual(changes,[4,5,6,7,8].slice(omit));
    assert.deepEqual(transfers,[0x5e2,0x5de,0x5da,0x5d7,0x5e6,0x5e9]);
    assert.deepEqual(battles,[9,0x89,10,0x8a].slice(omit));
    assert.deepEqual(gains,[0,1,3,4].slice(omit).map((id,i)=>[id,5,i+1]));
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
    assert.equal(ram[0xc2d9],40-omit);
    assert.equal(ram[0xc2fd],0xff);
    assert.ok(ram.slice(0xc2b9,0xc2d9).every(v=>v===255));
    assert.equal(ram[0xc2f9],0x80);
  }

  const at=(m,x,y)=>assert.deepEqual([ram[0xc2a5]+ram[0xc2a6]*256,
    (ram[0xc42c]+5)&255,(ram[0xc42d]+4)&255],[m,x,y]);
  function walk(path){
    for(const k of path){
      ram[0xff89]={U:64,D:128,L:32,R:16,A:1}[k];
      call(0x1a43);
      ram[0xff89]=0;
      for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
      call(0x1a43);
    }
  }
  const paths=['UUUULLUUUUUUUULUUU','DDRDDDDDDDDRRRRRRRUURUUUUU','DDDDDDLLLLLLLLLLLUUUU'];
  for(const prior of [0,4,5]) for(let mask=0;mask<8;mask++){
    const initialCounts=[4,4,4,4,4,3,4,4,0,0,1,0,0,1];
    if(prior)initialCounts[6]--;
    reset(0,initialCounts);
    ram[0xc2f8]=prior<<4;
    ram.set([0xdf,6],0xc442);
    call(0x391d);
    at(0x52c9,2,25);
    walk('UUUURRRRRRRRRUUUUUUUUUUUUUUUUUUU');
    at(0x52dc,23,20);
    for(const [i,id] of [2,5,6].entries()){
      walk(paths[i]);
      if(mask&(1<<i)){
        walk('A');
        initialCounts[id]++;
      }
      assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(initialCounts));
    }
    walk('DDDRRRRRRRRRRRUUUUUUDDDDLDDLLLLLLLUUUUUUUULUUDDRDDDDDDDDRRDDDD');
    at(0x52dc,23,20);
    walk('D');
    at(0x52c9,11,3);
    walk('U');
    at(0x52dc,23,20);
    assert.deepEqual(transfers,[0x5c0,0x6ff,0x5c0]);
    assert.equal((ram[0xc308]>>6)|((ram[0xc309]&1)<<2),mask);
    // 未開封の箱だけが先頭から詰めて再配置される。
    const remaining=[2,5,6].flatMap((id,i)=>mask&(1<<i)?[]:[[22+i,id]]);
    const active=[];
    for(let a=0xc600;a<0xc640;a+=16){
      if(!(ram[a]&128)) active.push([ram[a+12],ram[a+9]]);
    }
    assert.deepEqual(active,remaining);

    walk('UUUURUUUUUUUUUUURRRRRUUUU');
    at(0x4fdf,46,24);
    walk('DDLLULUUUUULLLLLLLLLLULLULULULLUULUULULULLLL');
    at(0x5000,32,61);
    walk('U'.repeat(59));
    at(0x5000,32,2);
    walk('DDRRRRRRURURU');
    assert.equal(events.at(-1),0x47);
    const n=initialCounts.reduce((a,b)=>a+b);
    if(n<35){at(0x5000,40,2);continue;}
    at(0x61fe,48,30);
    events.length=battles.length=transfers.length=0;
    walk('LUUUUUULUULLLLLLLLLLDLLLLL');
    at(0x5321,32,2);
    for(let j=0;j<1200 && ram[0xc2a5]+256*ram[0xc2a6]===0x5321;j++){
      const y=(ram[0xc42d]+4)&255;
      ram[0xff89]=(y>=7 && y<=58)||y===63?0:128;
      call(0x1a43);
    }
    at(0x52fb,28,9);
    walk('DDDDDDDDDDDDRRRRRRRRRRU');
    at(0x5366,32,37);
    walk('UULULLLLLU');
    at(0x5366,26,34);
    if(prior===4){
      const saved=ram.slice(), cpuState=call.save(), length=events.length;
      for(let index=0;index<=17;index++){
        if(index===7)continue;
        arrivals.length=0;
        keys=index===17?[1,2]:[1,...Array(index).fill(16),1];
        walk('A');
        assert.deepEqual(keys,[]);
        at(0x5366,26,34);
        assert.equal(ram[0xc2f9]>>4,0);
        assert.deepEqual(arrivals,[]);
        ram.set(saved);
        call.restore(cpuState);
        events.length=length;
      }
    }
    arrivals.length=0;
    keys=[1,...Array(7).fill(16),1];
    walk('A');
    assert.deepEqual(keys,[]);
    keys=null;
    assert.deepEqual(arrivals,[0x6cd]);
    at(0x53ac,29,4);
    assert.equal(ram[0xc2f9]>>4,1);
    walk('DDDDDLDA');
    assert.equal(ram[0xc2f9]>>4,2);
    walk('DDDDD');
    at(0x53ac,14,10);
    walk('LLLLLLLLLUUUUUURRURRRDDD'+'DDDDDDD'+'DDLLLULLUUUUURUUUA'+'DDDDDRDD');
    at(0x54a2,10,10);
    assert.deepEqual(arrivals,[0x6cd,0x54c,0x5d0,0x5d4,0x5d6,0x550,0x573,0x54e]);
    assert.deepEqual(events,[4,4,0x32,0x96,0x57,8,0x29,0x186]);
    assert.deepEqual(transfers,[0x5e8,0x5ca,0x54c,0x5d0,0x5d4,0x5d6,0x54e]);
    const counts=route40({ram,call,events,inventory,initialCounts,afterArrival:true});
    assert.equal(ram[0xc2d9],n+4);
    const saved=ram.slice(), cpuState=call.save();
    for(const collect of prior?[false,true]:[false]){
      ram.set(saved);
      call.restore(cpuState);
      events.length=battles.length=transfers.length=0;
      route42({ram,call,events,inventory,initialCounts:counts,battles,transfers,after40:true,collect});
      assert.equal(ram[0xc2d9],n+6+Number(collect));
    }
  }
});
