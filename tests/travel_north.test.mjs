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

async function north(){
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=500000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const events=[], transfers=[];
  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const position=()=>[ram[0xc42c]+5,(ram[0xc42d]+4)&255];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  const call=createCpu(a=>{
    if(skip.has(a)) return 0xc9;
    if(a===0x391d && ram[0xc443]===0) events.push([ram[0xc442],...position(),ram[0xc2fd]]);
    if(a===0x710 && ram[0x2100]===11){
      const pc=ram[0xffa2]+256*ram[0xffa3];
      const op=0x28000+pc;
      if(rom[op]===0x19 && rom[op+1]===6) transfers.push([pc,rom[op+1],rom[op+2]]);
    }
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },bootSP,0,0);
  const initial=call.save();
  function enter(c,e,n,p){
    events.length=transfers.length=0;
    call.restore(initial);
    ram.fill(0);
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xc2a0]=0xe4;
    ram[0xc2fc]=c*16;
    ram[0xc2fd]=e*16+n;
    ram[0xc302]=p*16;
    ram[0xc2d9]=67;
    ram[0xc0a9]=38;
    ram.set([0x10,0x60],0xc2a5);
    ram.set([27,24,80,64],0xc42c);
    ram.set([0xaa,6],0xc442);
    call(0x391d);
    assert.equal(map(),0x6097);
    assert.deepEqual(position(),[32,61]);
    call(0x1a43);
  }
  function step(key){
    ram[0xff89]=key;
    call(0x1a43);
    ram[0xff89]=0;
    for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
    assert.equal(ram[0xc43d],0);
    call(0x1a43);
  }
  return {ram,call,map,position,step,enter,events,transfers};
}


// Each pair is [y, state 0F] on entry to 00:04. Repeated y values
// distinguish a return to the same end from crossing the full conveyor.
function turns(n){
  const pass=[[58,3],[6,4]];
  if(n<4) return [[58,n],[6,4]];
  if(n===5) return [[58,5],...pass];
  if(n===4) return [[58,4],[6,15],[58,5],...pass];
  const retry=[[58,15],[58,5],...pass];
  return n===15 ? retry : [[58,n],[58,4],...retry];
}

test('Local SM83: hold up from 06:AA through 00:9E then walk to 00:5C',local,async()=>{
  const {ram,call,map,position,step,enter,events,transfers}=await north();
  for(const c of [0,3]) for(const e of [0,14]) for(const p of [13,14]) for(let n=0;n<16;n++){
    const context=JSON.stringify({c,e,n,p});
    enter(c,e,n,p);
    for(let i=0;i<600 && map()===0x6097;i++){
      ram[0xff89]=64;
      call(0x1a43);
    }
    ram[0xff89]=0;
    assert.equal(map(),0x61fe,context);
    assert.deepEqual(position(),[33,38],context);
    assert.equal(ram[0xc2fd],0xef,context);
    assert.equal(ram[0xc302],p*16,context);
    step(32);
    for(let i=0;i<5;i++) step(64);
    assert.equal(map(),0x6233,context);
    assert.deepEqual(position(),[32,51],context);
    assert.equal(ram[0xc302],p*16,context);
    assert.deepEqual(events,[
      [0x32,32,61,e*16+n],
      ...turns(n).map(([y,v])=>[4,32,y,0xf0+v]),
      [0x9e,32,1,0xff],[0x5c,32,33,0xef],
    ],context);
    assert.deepEqual(transfers,[[0x673a,6,0xae],[0x5690,6,0xca]],context);
  }
});
