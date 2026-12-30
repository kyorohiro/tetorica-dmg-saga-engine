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
const local={skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false};

test('Local SM83: south side of 00:84 through 06:A8 before recruitment',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=500000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const events=[], transfers=[], battles=[];
  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const position=()=>[ram[0xc42c]+5,(ram[0xc42d]+4)&255];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  let terrain;
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x3c93,0x1570]);
  const call=createCpu(a=>{
    const pc=a,r=ram;
    if(map()===0x5fc9 && dialogue.has(a)) return 0xc9;
    if(pc===0x190f){
      battles.push(r[0xc7f3]);
      return 0xc9;
    }
    const bank=r[0x2100];
    if(bank===13){
      // Substitute the post-action victory condition, keeping the result check.
      if(pc===0x4000){
        terrain=r.slice(0xd000,0xe000);
        r.fill(0,0xd000,0xd800);
        r[0xd001]=1;
        r[0xd50a]=255;
      }
      if(pc>=0x4000 && pc<=0x4002) return [0xc3,0x17,0x42][pc-0x4000];
      // Change input at the second read. Keep 4160 -> 01F2 -> 06F4
      // so FF8B is cleared before field party addresses are calculated.
      if(pc===0x4157) r[0xff89]=2;
      if([0x20,0x550,0x437e,0x1915].includes(pc)) return 0xc9;
    }
    if(pc===0xf10){
      assert.equal(r[0xc763],0);
      r.set(terrain,0xd000); // substitute the skipped field restoration
      terrain=null;
    }
    if(a===0x28a1 || skip.has(a)) return 0xc9; // omit random encounters and rendering
    if(a===0x391d && ram[0xc443]===0) events.push(ram[0xc442]);
    if(a===0x1ad9) transfers.push([ram[0xc443],ram[0xc442]]);
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },bootSP,0,0);
  ram[0xff88]=ram[0x2100]=7;
  ram.set([0xcb,0,0xc9],0xc0e9);
  seedDialogueStack(ram);
  ram[0xc2a0]=0xe4;
  ram[0xc2fd]=0xd3;
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xc302]=0xc0;
  ram[0xc2d9]=59;
  ram.set([0xbe,0x5f],0xc2a5);
  ram.set([3,7,80,64],0xc42c);
  ram.set([0xa3,6],0xc442);
  call(0x391d);
  function check(id,x,y,flags){
    assert.deepEqual([map(),...position(),ram[0xc2fd]],[id,x,y,flags]);
  }
  // State 00, 0B, 0C/0D, 10, 18, and total MAGI.
  const progress=()=>[ram[0xc2f6]>>4,ram[0xc2fb]&15,ram[0xc2fc],ram[0xc2fe]>>4,ram[0xc302]>>4,ram[0xc2d9]];
  function ride(direction,end){
    const start=map();
    for(let i=0;i<1200 && map()===start;i++){
      ram[0xff89]=position()[1]===end?0:direction;
      call(0x1a43);
    }
    ram[0xff89]=0;
    assert.notEqual(map(),start);
  }
  function walk(str){
    for(const [,k,n] of str.matchAll(/([UDLR])([0-9]+)/g)){
      for(let i=0;i<Number(n);i++){
        ram[0xff89]={U:64,D:128,L:32,R:16}[k];
        call(0x1a43);
        ram[0xff89]=0;
        for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
        call(0x1a43);
      }
    }
  }
  check(0x5fc9,21,37,0xd3);
  walk('U8');
  check(0x5fc9,21,29,0xd3);
  assert.deepEqual(progress(),[0,0,0,0,12,59]);
  ram[0xff89]=1;
  call(0x1a43);
  ram[0xff89]=0;
  assert.deepEqual(battles,[2]);
  assert.equal(terrain,null);
  assert.deepEqual(progress(),[0,1,0,0,13,67]);
  walk('U14R16D4L1D3R2D3L2D3R2D3L1D2');
  check(0x5f48,44,34,0xd3);
  walk('D1L1D3R2D3L2D3R2D3L1D10');
  check(0x5f24,30,15,0xc3);
  walk('D1R28U8L1U1');
  check(0x5fe8,32,61,0xf3);
  ride(64,1);
  check(0x61fe,22,42,0xff);
  walk('R7U2');
  check(0x607e,32,2,0xff);
  ride(128,63);
  check(0x5ff9,40,14,0xe3);
  walk('L8U2');
  check(0x6010,32,41,0xe3);
  assert.deepEqual(progress(),[0,1,0,0,13,67]);
  assert.deepEqual(events,[0x84,0x54,0x9b,0x32,4,4,4,4,0x32,0x9d]);
  assert.deepEqual(transfers,[0xa3,0xa4,0xa6,0x8d,0x8e,0xad,0xb6,0xa8].map(id=>[6,id]));
});
