import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline,inventory} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false};

test('Local SM83: revisit 00:55 after 00:8E',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=500000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const events=[], transfers=[];
  const boundary=new Error('interaction queued');
  let interacting=false, acting=false;
  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const position=()=>[ram[0xc42c]+5,(ram[0xc42d]+4)&255];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  const call=createCpu(a=>{
    if(interacting && a===0x391d && ram[0xc443]<=1) throw boundary;
    if(skip.has(a)) return 0xc9;
    if(acting && [0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x3c93,0x2d00,0x1570].includes(a)) return 0xc9;
    if(a===0x391d && ram[0xc443]===0) events.push(ram[0xc442]);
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
  // d=0 is an artificial pre-battle control. The gate increments state 18 only after a win.
  for(const d of [0,2,3,4]) for(const p of [14,15]){
    interacting=false;
    call.restore(initial);
    events.length=transfers.length=0;
    ram.fill(0);
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    ram[0xc2a0]=0xe4;
    ram[0xc2fc]=0x30|d;
    ram[0xc2fd]=0xef;
    ram[0xc2f6]=d===4?0xb0:0;
    ram[0xc302]=p*16;
    if(d>=3) ram[0xc2fe]=0x10; // 00:8F incremented state 10
    ram[0xc2d9]=67;
    ram[0xc0a9]=38;
    ram.set([0x33,0x62],0xc2a5);
    ram.set([27,9,80,64],0xc42c);
    ram.set([0x6e,0],0xc442);
    acting=true;
    call(0x391d);
    acting=false;
    function walk(path){
      for(const c of path){
        acting=c==="A";
        ram[0xff89]={L:32,R:16,U:64,D:128,A:1}[c];
        call(0x1a43);
        ram[0xff89]=0;
        for(let n=0;n<16 && ram[0xc43d];n++) call(0x1a43);
        assert.equal(ram[0xc43d],0);
        call(0x1a43);
      }
    }
    call(0x1a43);
    assert.deepEqual([map(),...position()],[0x5ff9,25,20]);
    walk('U');
    assert.deepEqual([map(),...position()],[0x6174,24,23]);
    assert.equal(ram[0xc302],p*16);
    walk('DRRRRRUUUUUUUUR');
    assert.deepEqual([map(),...position()],[0x6010,23,31]);
    walk('RRRRRRRRRUU');
    assert.deepEqual(position(),[32,29]);
    walk(d>=3?'U':'A');
    acting=false;
    for(let i=0;i<600 && map()===0x6097;i++){ram[0xff89]=64;call(0x1a43);}
    walk('LUUUUU');
    walk('UUUUUULUULUUUUULUULLUUUUUUUUUULUUUUUUURRUUURRUUURR');
    assert.deepEqual([map(),...position()],[0x6233,32,13]);
    assert.equal(ram[0xc302],p*16);
    assert.equal(ram[0xc2fc],0x30|d);
    assert.deepEqual(events,[0x6e,0x55,0x31,...(d>=3?[]:[0x4d]),0x32,4,4,0x9e,0x5c]);
    assert.deepEqual(transfers,[[0x560a,6,0xc6],[0x673a,6,0xae],[0x5690,6,0xca]]);
    walk('U');
    if(d===0 || d===3){
      assert.deepEqual(position(),[32,13]);
      interacting=true;
      assert.throws(()=>walk('A'),e=>e===boundary);
      assert.equal(256*ram[0xc443]+ram[0xc442],d===0?0x8e:0x1e6);
    }else assert.deepEqual(position(),[32,12]);
  }
});

test('Local: candidates for reaching F from E and re-entering 00:8E', {skip:!existsSync(file)},()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const maps=inventory(rom.subarray(0x1c000,0x20000));
  const rows=[];
  for(const m of maps) for(const r of [...m.entries,...m.rows]){
    if(r.type===0 && (r.arg??r.event)===0x8e) rows.push([m.address,r.number,r.condition]);
  }
  assert.deepEqual(rows,[1,2,3].map(n=>[0x6233,n,{id:13,min:0,max:0}]));
  // Over-approximate the viewer's operand masks, including non-code bytes.
  // These are candidate positions, not proof of executable instructions.
  const unlock=[], reset=[], calls=[];
  for(const bank of [10,11,15]){
    const base=bank*0x4000;
    for(let off=base;off<base+0x3fff;off++){
      const pc=off-base+0x4000, op=rom[off], id=rom[off+1]&31, value=rom[off+2]&15;
      if(id===24 && (op===0x12 || (op===0x14 && value===15))) unlock.push([bank,pc]);
      if(id===13 && (op===0x13 || (op===0x14 && value===0))) reset.push([bank,pc]);
      if(op===0x19 && rom[off+1]===0 && rom[off+2]===0x8e) calls.push([bank,pc]);
    }
  }
  assert.deepEqual(unlock,[[11,0x6539]]);
  assert.deepEqual(reset,[[15,0x403d]]);
  assert.equal(new Set(rom.subarray(0x3c000,0x3c100)).size,256); // 0F:4000 permutation
  assert.deepEqual(calls,[]);
});
