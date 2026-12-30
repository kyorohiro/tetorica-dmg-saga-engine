import {bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline} from '../docs/viewer/maps.mjs';
import {dialogue} from "../docs/viewer/dialogue.mjs";

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'通常版ROMが必要':!existsSync(cpu)?'TETORICA_SM83を指定':false};

test('SM83 通知の名前8バイトと持ち物の再選択後のPC',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  for(const [pc,id,address,next] of [
    [0x423f,3,0x6e58,0x4241],[0x4287,0x1d,0x6728,0x4289],
    [0x4287,0x79,0x6a08,0x4289],[0x44fc,3,0x6a00,0x44ff],
    [0x4280,0,null,0x4282]
  ]){
    const ram=new Uint8Array(65536);
    const answers=[255,255,4];
    let printed=0;
    const call=createCpu(a=>{
      if(a===0x1570){
        printed++;
        assert.deepEqual([...ram.slice(0xc785,0xc78d)],[...rom.slice(0x38000+address,0x38008+address)]);
        return 0xc9;
      }
      // Omit window drawing, provide FF8C for the original 18D5 input routine.
      if(a===0x18dc){ram[0xff8c]=answers.shift();return 0xc9;}
      if([0x14e3,8,0x1518].includes(a))return 0xc9;
      return a<0x4000?rom[a]:a<0x8000?rom[(ram[0x2100]-1)*0x4000+a]:ram[a];
    },(a,v)=>{ram[a]=v;},bootSP,0,0);
    ram[0xff88]=ram[0x2100]=10;
    ram[0xc71d]=id;
    ram.set([pc&255,pc>>8],0xffa2);
    call(0x710);
    assert.equal(ram[0xffa2]+256*ram[0xffa3],next);
    assert.equal(printed,address?1:0);
    if(!address){
      assert.equal(answers.length,0);
      assert.equal(ram[0xff8c],4);
    }
    const {steps}=dialogue(rom,{bank:10,pc},[]);
    assert.equal(steps[1].pc,next);
    if(pc===0x44fc)assert.match(steps[0].source,/6A00/);
  }
});
