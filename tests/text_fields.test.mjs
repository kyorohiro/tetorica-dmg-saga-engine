import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {textField} from '../docs/viewer/text-fields.mjs';
import {dialogue} from '../docs/viewer/dialogue.mjs';
import {bootSP} from './sm83_stack.mjs';

test('RAM text fields retain symbolic sources and leave the next opcode intact',()=>{
  const rom=new Uint8Array(0x8000);
  for(const [op,arg,address] of [[31,10,'D906'],[31,12,'D90A'],[31,255,'C709'],
    [33,4,'C204'],[33,5,'C73D'],[33,12,'C744'],[33,13,'D906'],[33,16,'C709'],
    [33,17,'D50A'],[33,19,'D70A']]){
    for(const prefix of [[],[32]]){
      rom.set([...prefix,op,arg,0x80,0],0x4100);
      const {steps,end}=dialogue(rom,{bank:1,pc:0x4100},[]);
      assert.equal(end,'finished');
      assert.ok(steps[0].placeholder.includes(address));
      assert.equal(steps[1].pc,0x4102+prefix.length);
    }
  }
});

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83?pathToFileURL(process.env.TETORICA_SM83)
  :new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
test('Local SM83: 1F and 21 select RAM fields in both FF8B modes',{
  skip:!existsSync(file)||!existsSync(cpu)
},async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file),r=new Uint8Array(65536);
  const done=Symbol();
  const call=createCpu(a=>{
    if((a===0x15b1||a===0x1562)&&call.save().pc===a)throw done;
    return a>=0x8000?r[a]:rom[a<0x4000?a:(r[0x2100]-1)*0x4000+a];
  },(a,v)=>{r[a]=v},bootSP,0,0);
  const initial=call.save();
  for(const prefix of [[],[0x20]])for(const mode of [0,1])for(const op of [31,33])for(let arg=0;arg<256;arg++){
    for(const active of op===33&&arg>=17&&arg<=19?[0,1]:[1]){
      r.fill(0);
      r[0x2100]=r[0xff88]=1;
      r[0xff8b]=mode;
      r[0xc2a0]=0x1b;
      r[0xc709]=2;
      for(let i=0;i<5;i++){
        r[0xc204+i*32]=10+i;
        r[0xc204+i*256]=10+i;
      }
      for(let i=0;i<8;i++)r[0xc73d+i]=20+i;
      for(let i=0;i<3;i++){
        r[0xd906+i*2]=i+1;
        r[0xd500+i*256]=active;
        r[0xd50a+i*256]=30+i;
      }
      r.set([...prefix,op,arg,42],0xc900);
      r.set([0,0xc9],0xffa2);
      call.restore({...initial,registers:initial.registers.slice()});
      assert.throws(()=>call(0x70c),e=>e===done);
      const {pc,registers:g}=call.save();
      const field=textField(op,arg,r)??{address:0x6ec0+42*8,size:8};
      assert.deepEqual([pc,g[0],r[0xffa2]],[field.blank?0x1562:0x15b1,field.size,prefix.length+(op===33&&arg>=20?3:2)]);
      assert.equal(r[0xc77b]!==0,!!prefix.length);
      assert.equal(r[0x2100],op===33&&!field.blank?15:1);
      if(!field.blank)assert.equal(g[4]*256+g[5],field.address,[mode,op,arg].join('/'));
    }
  }
});
