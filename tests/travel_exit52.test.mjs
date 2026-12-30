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

test('SM83 で52DCの3箱の開封全8通りから00:59と05:C1を経て門47まで歩く',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=3000000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const events=[],transfers=[];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x2d00,0x1570]);
  const call=createCpu(a=>{
    if(a===0x3844 || a===0x3887) return 0;
    if(a===0x2cbe) return 0xc9;
    // 00:59 の転送も記録するため、入口ではなく 00:1BF0 で調べる。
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
  const initial=call.save();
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
  for(let mask=0;mask<8;mask++){
    const counts=[4,4,4,4,4,3,4,4,0,0,1,0,0,1];
    ram.fill(0);
    ram[0xff44]=0x90;
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    call.restore(initial);
    events.length=transfers.length=0;
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xc2a0]=0xe4;
    ram[0xc2fd]=0xff;
    ram.fill(255,0xc2b9,0xc2d9);
    ram.set(inventory(counts),0xc2d9);
    ram[0xc0a9]=38;
    ram.set([0xfe,0x61],0xc2a5);
    ram.set([0xdf,6],0xc442);
    call(0x391d);
    at(0x52c9,2,25);
    walk('UUUURRRRRRRRRUUUUUUUUUUUUUUUUUUU');
    at(0x52dc,23,20);
    for(const [i,id] of [2,5,6].entries()){
      walk(paths[i]);
      if(mask&(1<<i)){
        walk('A');
        counts[id]++;
      }
      assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
    }
    walk('DDDRRRRRRRRRRRUUUUUUDDDDLDDLLLLLLLUUUUUUUULUUDDRDDDDDDDDRRDDDD');
    at(0x52dc,23,20);
    const checkItems=()=>{
      assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
      assert.equal((ram[0xc308]>>6)|((ram[0xc309]&1)<<2),mask);
    };
    checkItems();
    walk('UUUURUUUUUUUUUUURRRRRUUU');
    at(0x52dc,29,2);
    walk('U');
    at(0x4fdf,46,24);
    assert.deepEqual(events,[0x59]);
    assert.deepEqual(transfers,[0x6df,0x5c0,0x5b6]);
    checkItems();

    walk('DDLLULUUUUULLLLLLLLLLULLULULULLUULUULULULLL');
    at(0x4fdf,21,10);
    walk('L');
    at(0x5000,32,61);
    assert.deepEqual(events,[0x59,0x32]);
    assert.deepEqual(transfers,[0x6df,0x5c0,0x5b6,0x5c1]);
    checkItems();

    walk('U'.repeat(59));
    at(0x5000,32,2);
    walk('DDRRRRRRURURU');
    assert.deepEqual(events,[0x59,0x32,4,4,4,4,0x47]);
    const pass=counts.reduce((a,b)=>a+b)>=35;
    if(pass) at(0x61fe,48,30);
    else at(0x5000,40,2);
    assert.deepEqual(transfers.slice(4),pass?[0x5c5]:[]);
    checkItems();
  }
});
