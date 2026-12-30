import {bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline,inventory} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?"通常版ROMが必要":!existsSync(cpu)?"TETORICA_SM83を指定":false};

test('命令09 FFの編成抽選と固定引数の乱数位置',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const bank=rom.subarray(7*16384,8*16384);
  const maps=inventory(bank,{include0E:true}).filter(m=>bank[m.address-0x4000+3]&64);
  const ram=new Uint8Array(65536);
  const end=Error('区間終了');
  let stop,selected,slot;
  const call=createCpu(a=>{
    if(a===stop) throw end;
    if(a===0x2b14){
      assert.equal(selected,undefined);
      selected=call.save().registers[1];
    }
    if(a===0x2b12) slot=call.save().registers[1];
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },bootSP,0,0);
  const init=call.save();
  function run(from,to){
    stop=to;
    call.restore(init);
    assert.throws(()=>call(from),e=>e===end);
  }
  const rows=new Set();
  for(const {address} of maps){
    ram[0xc44b]=address&255;
    ram[0xc44c]=address>>8;
    run(0x1caf,0x1cf5);
    const row=ram[0xc454];
    assert.equal(row,bank[address-0x4000+4]);
    if(address===0x5f24) assert.deepEqual([row,ram[0xc455]],[0x62,11]);
    const special=new Map([[0x78,0x62bc],[0x79,0x62d3],[0x7a,0x62ea],[0x7e,0x634c]]);
    if(special.has(row)) assert.equal(address,special.get(row));
    rows.add(row);
  }
  assert.equal(maps.length,136);
  assert.deepEqual([...rows].sort((a,b)=>a-b),Array.from({length:135},(_,i)=>i).filter(i=>i!==0x83));

  function battle(arg,row,start,people,id){
    ram.fill(0);
    ram[0x2100]=ram[0xff88]=13;
    ram[0xff8b]=1;
    ram[0xc454]=row;
    ram[0xc0aa]=start;
    ram[0xc0ab]=people;
    ram[0xffa3]=0xc8;
    ram[0xc800]=arg;
    selected=slot=undefined;
    run(0x0ede,0x2b82);
    assert.equal(ram[0xc7f3],arg);
    assert.equal(selected,id);
    assert.equal(ram[0xc0aa],(start+Number(arg===255))&255);
    assert.equal(ram[0xc0ab],(people+3)&255);
    assert.equal(ram[0xc0a5],0);
    assert.equal(ram[0xc0a9],0);
    const base=0x36c70+5*(id&127);
    const flags=rom[base+3+(id>>7)];
    assert.equal(ram[0xcfea],flags);
    assert.equal(ram[0xd844],flags);
    for(let i=0;i<3;i++){
      assert.equal(ram[0xcfe1+2*i],rom[base+i]);
      const range=rom[0x36ef0+3*(flags&31)+i];
      const min=range>>4,max=range&15;
      const roll=rom[0x3c000+((people+i+1)&255)];
      assert.equal(ram[0xcfe0+2*i],min+roll%(max-min+1));
    }
  }
  const totals=new Map();
  let rare=0;
  for(const row of rows){
    const counts=Array(8).fill(0);
    for(let start=0;start<256;start++){
      const roll=rom[0x3c000+((start+1)&255)];
      const index=[246,229,195,127,59,25,8,0].findIndex(t=>roll>=t);
      const id=rom[0x36570+8*row+index];
      battle(255,row,start,255-start,id);
      assert.equal(slot,index);
      counts[slot]++;
      if(id===255){
        assert.equal(ram[0xcfea],0x2a);
        totals.set(row,(totals.get(row)??0)+1);
      }
      if(id===0x8d){
        assert.equal(row,0x7e);
        assert.equal(index,7);
        assert.equal(ram[0xcfe0],0);
        assert.equal(ram[0xcfe2],1);
        assert.equal(ram[0xcfe3],0xec);
        rare++;
      }
    }
    assert.deepEqual(counts,[10,17,34,68,68,34,17,8]);
  }
  assert.equal(rare,8);
  assert.deepEqual(totals,new Map([[0x78,17],[0x79,68],[0x7a,17]]));
  for(let id=0;id<255;id++){
    for(let people=0;people<256;people++){
      battle(id,0x62,255,people,id);
      assert.equal(slot,undefined);
    }
  }
});
