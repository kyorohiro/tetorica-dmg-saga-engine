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

test('05:4Bから7個を集めて05:B0で帰還し、25個で05:42まで歩く',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=3000000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const events=[], transfers=[];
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
  ram[0xff44]=0x90;
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xff88]=ram[0x2100]=7;
  ram.set([0xcb,0,0xc9],0xc0e9);
  seedDialogueStack(ram);
  ram[0xc2a0]=0xe4;
  ram[0xc2fd]=0xff;
  ram.fill(255,0xc2b9,0xc2d9);
  const counts=[3,2,2,2,2,2,2,2,0,0,0,0,0,1];
  const check=()=>assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
  ram.set(inventory(counts),0xc2d9);
  ram[0xc0a9]=38;
  ram.set([0x0a,0x4a],0xc2a5);
  ram.set([0x4b,5],0xc442);
  call(0x391d);
  at(0x4f3b,27,11);
  const rooms=[
    [1,37,26,'DDDDDDDDDRRDRDDDDDLDDDDDDDDLLUUUU',
      'LLLLLLLLLLLUURRRRRRRRRRUULLLLLLLLLLLUURRRRRRRRRRRRUULLLLLLLLLLLLLLDDDDDDLLUUUUUUUURRRRRRRRRRRRRRRRUULLLLLLLLLLLLLLUUUUUUUUUUUUUUUURURRRRRUURRRR'],
    [3,27,12,'DDDRRUUUUUUUURUUUUULULLLLDLDDDDDRRURUURU',
      'URRRRRRRRRRRRRRUUUUUUUUUUUUUUUUUULLLLDDDLDLDDDDDDLLLLLUULULULLUUUU'],
    [4,24,12,'LDDLDLLUUUUURURRUUULLLLDLDLDLDLDLDLDLDLDLDLDLDLL',
      'URRRRRRURUUUULLLLLLLLLUUUUUUUURURUUUUUUUUUUUUUUU'],
    [5,24,12,'RURURURURURURURURURURURURURRRRRRRRDRDRDRDRDRDRDRDRDRDRDRDRR',
      'ULLLLLLLUUURRRRRRRURUUUULLLLLLULUUUUUUULULUUUUUUUUUUUUU'],
    [6,28,10,'LULULULULULULULULULULULULULLLLDDDLLDLDDDDDRDDDDDDDDLDDDDDDDDDDRDDDRDDDDDDDDDDDLLU',
      'RRDDDDLLLULUUUULUUUUUUULUUURURUUUURURUURRRUUUUUUUUUUUL'],
    [7,46,17,'RRUUUUUUUUUUULUUULUUUUUUUUUURUUUUUUUULUUUUURURRRRDRDDDDDLDDDDDDDDRDDDDDDDDDDLDDDLDDDDDDDDDDDRRU',
      'UURRUUUUURRRUUUUUUUUUURRRUUUUURRRUUU'],
  ];
  for(const [i,[id,x,y,enter,approach]] of rooms.entries()){
    walk(enter);
    assert.equal(transfers.at(-1),0x57f+i);
    walk(approach);
    at(0x4f5a+18*i,x,y);
    check();
    walk('UA');
    assert.equal(events.at(-1),0x1f+i);
    assert.equal(transfers.at(-1),0x6ff);
    counts[id]++;
    check();
  }
  at(0x4f3b,30,58);
  walk('LLUUUUUUUUUUURUUURUUUUUUUUUULUUUUUUUURUUUUULULLUUUUUUUULLUUUUURUR');
  // 00:1E 直前から合計、内訳、6室の状態を独立に変更する。
  at(0x4f3b,27,6);
  {
    const start=ram.slice(),before=call.save(),e=events.length,t=transfers.length;
    const restore=()=>{
      ram.set(start);call.restore(before);
      events.length=e;transfers.length=t;
    };
    assert.deepEqual([...start.slice(0xc2ff,0xc304)],[1,0x11,0x11,0,0x10]);
    const enter=open=>{
      walk('U');
      assert.deepEqual(events.slice(e),[0x1e]);
      if(open)at(0x4fc6,26,41);
      else at(0x4f3b,27,7);
    };
    for(let total=0;total<256;total++){
      restore();
      ram[0xc2d9]=total;
      enter(total>=24);
    }
    for(let mask=0;mask<64;mask++)for(const total of [23,24]){
      restore();
      for(const [i,offset] of [0,1,1,2,2,4].entries()){
        if(mask&(1<<i))ram[0xc2ff+offset]&=~(i%2?0x10:1);
      }
      const adjusted=counts.slice();
      adjusted[7]-=24-total;
      ram.set(inventory(adjusted),0xc2d9);
      enter(total===24);
    }
    restore();
  }
  walk('U');
  at(0x4fc6,26,41);
  walk('UUUUUUUUUUULLUUUUURUUULLLLLUUUUUURRDDDDRRRRU');
  at(0x4fc6,26,19);
  walk('UA');
  assert.deepEqual(battles,[0x8b]);
  assert.equal(ram[0xc2ff]&15,2);
  check();
  walk('UUU');
  at(0x4fc6,26,16);
  walk('UA');
  counts[2]++;
  check();
  at(0x4a0a,18,13);
  assert.deepEqual([ram[0xc2f8]>>4,ram[0xc304]&15],[0,0]);
  walk('D'.repeat(11));
  at(0x4a0a,39,31);
  walk('D'.repeat(14));
  at(0x4807,20,30);
  walk('LLUUULULULUUUUULUUURRURRUUUUURRRRUUURRRRRRRRRUUUR');
  at(0x4c1d,32,61);
  walk('U'.repeat(60));
  at(0x61fe,28,47);
  assert.deepEqual([ram[0xc2f8]>>4,ram[0xc304]&15],[0,0]);
  assert.deepEqual(events,[0x1f,0x20,0x21,0x22,0x23,0x24,0x1e,0x159,0x25,0x31,0x32,0x43,0x43,0x43,4]);
  assert.deepEqual(transfers,[0x54b,0x57f,0x6ff,0x580,0x6ff,0x581,0x6ff,0x582,0x6ff,
    0x583,0x6ff,0x584,0x6ff,0x57e,0x5b0,0x532,0x523,0x540,0x542]);
  check();
});
