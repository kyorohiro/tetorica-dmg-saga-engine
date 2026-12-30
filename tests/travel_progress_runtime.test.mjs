import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline} from '../docs/viewer/maps.mjs';
import {dialogue} from '../docs/viewer/dialogue.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false};

test('Local SM83: state 18 assignment, guard and increment drive the next travel menu',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536);
  let polls,selected;
  const call=createCpu(a=>{
    // Same rendering/wait exclusions as menuMachine in item_runtime.test.mjs.
    if([0xa4,0x10,0x18,0x1a9,0x1ad].includes(a)) return 0xc9;
    if(a===0x1a7) return 0x3e;
    if(a===0x1a8){polls++; return 2;} // cancel after generating the list
    if(a===0x5caa && ram[0x2100]===1) selected=true;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100 || (a>=0x9800 && a<0xa000));
    ram[a]=v;
  },bootSP,0,0);
  const initial=call.save();
  const cursor=()=>ram[0xffa2]+256*ram[0xffa3];
  const cases=[
    [0x6020,()=>13],
    [0x5603,n=>Math.max(n,14)],
    [0x5606,()=>14], // control: deliberately bypass the preceding guard
    [0x6539,n=>Math.min(n+1,15)]
  ];
  for(const [pc,expected] of cases) for(let packed=0;packed<256;packed++){
    call.restore(initial);
    ram.fill(0,0xc000);
    ram[0xff88]=ram[0x2100]=11;
    ram[0xc302]=packed;
    ram.set([pc&255,pc>>8],0xffa2);
    const prev=packed>>4, next=expected(prev);
    const state=new Uint8Array(32);
    state[0x18]=prev;
    state[0x19]=packed&15;
    const {steps}=dialogue(rom,{bank:11,pc},state,[]);
    const count=pc===0x5603 && prev<14 ? 2 : 1;
    for(let i=0;i<count;i++){
      assert.equal(steps[i].id,0x18);
      call(0x710);
      assert.equal(cursor(),steps[i+1].pc);
      if(pc===0x5603 && i===0){
        assert.equal(cursor(),prev<14?0x5606:0x560a);
        assert.equal(ram[0xc302],packed);
      }
      assert.equal(ram[0xc302]>>4,steps[i].after??prev);
    }
    assert.equal(ram[0xc302],(next<<4)|(packed&15));

    // Keep C302 untouched while switching to the field item handler.
    ram[0xff88]=ram[0x2100]=1;
    seedDialogueStack(ram);
    ram.set([0xcb,0,0xc9],0xc0e9);
    ram.set([0x3e,0,0xc3],0xc0e4);
    ram[0xc2a0]=0xe4;
    ram[0xc207]=100;
    ram[0xc20f]=ram[0xcff0]=0x77;
    ram[0xc210]=3;
    polls=0;
    selected=false;
    call(0x5bc6);
    assert.ok(selected);
    assert.equal(polls,1);
    assert.equal(ram[0xc7ca],next+1);
    assert.equal(ram[0xff8c],255);
    assert.equal(ram[0xc302],(next<<4)|(packed&15));
  }
});
