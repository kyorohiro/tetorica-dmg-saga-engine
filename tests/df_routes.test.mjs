import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {bootSP} from './sm83_stack.mjs';
import {baseline} from '../docs/viewer/maps.mjs';
import {importProject} from '../docs/reference/project.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false};

test('Local SM83: distinguish DF as an encounter from recruitment and meat results',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const {files}=await importProject(new Blob([rom]));
  const {createCpu}=await import(cpu);
  const ram=new Uint8Array(65536);
  const writes=[];
  let readProbe=false,reads=0;
  const call=createCpu(a=>{
    if(readProbe){
      if(a===0xc204)reads++;
      if([0x0d51,0x1552,0x63e1].includes(a))return 0xc9;
    }
    if([0x01dd,0x4349,0x2b82,0x4038].includes(a)&&ram[0x2100]===13)return 0xc9;
    if(a===0x20&&ram[0x2100]===12)return 0xc9;
    if(a<0x4000)return rom[a];
    if(a>=0x8000)return ram[a];
    return rom[(ram[0x2100]-1)*0x4000+a];
  },(a,v)=>{
    if(a>=0xc204&&a<=0xc284&&(a&31)===4)writes.push([a,v]);
    ram[a]=v;
  },bootSP,0,0);
  ram[0xff88]=ram[0x2100]=1;
  const members=[];
  for(let state=0;state<16;state++){
    ram.fill(0,0xc000,0xe000);
    ram[0xc2f6]=state<<4;
    ram[0xc2a0]=0xe4;
    writes.length=0;
    call(0x0f48);
    assert.deepEqual(writes,[[0xc284,0xe0+state]]);
    members.push(ram[0xc284]);
  }
  assert.deepEqual(members,Array.from({length:16},(_,i)=>0xe0+i));
  // Absolute CALL / JP, including NZ, Z, NC and C. Also check direct LD
  // instructions that address any member's species byte or load its address.
  const sites=[];
  for(const target of [0x055d,0x019e])for(const op of [0xcd,0xc3,0xc4,0xcc,0xd4,0xdc,0xc2,0xca,0xd2,0xda]){
    const bytes=Buffer.from([op,target&255,target>>8]);
    for(let at=rom.indexOf(bytes);at!==-1;at=rom.indexOf(bytes,at+1))sites.push(at);
  }
  assert.deepEqual(sites,[0x0f5d,0x019e,0x6152]);
  const references=[];
  for(let at=0;at<rom.length-2;at++){
    if(![0x01,0x11,0x21,0xea].includes(rom[at]))continue;
    const address=rom.readUInt16LE(at+1);
    if(address>=0xc204&&address<=0xc284&&(address&31)===4)references.push([at,rom[at],address]);
  }
  assert.deepEqual(references,[0x573,0xd41,0x1075,0x63da,0x342ac].map(at=>[at,0x21,0xc204]));
  // Inspect only the first use of HL. At 0D41 the caller's AF is popped,
  // so start at 0D4D with the party base in HL and A = 0 instead.
  readProbe=true;
  for(const pc of [0x0d4d,0x1075,0x63da]){
    ram[0xc204]=0xdf;
    const state=call.save();
    state.registers.set([0xc2,4],4);
    state.registers[7]=0;
    call.restore(state);
    reads=writes.length=0;
    call(pc);
    assert.equal(reads,1);
    assert.deepEqual(writes,[]);
  }
  readProbe=false;
  const enemy=files.get('enemies/DF.json');
  assert.deepEqual(enemy.formations,[0x75]);
  const formation=files.get('formations/75.json');
  assert.deepEqual(formation.maps,[0x62a5,0x62bc]);
  assert.equal(files.get('formations/F5.json').groups[2].max,0);
  assert.equal(rom.subarray(0x33900,0x33b40).includes(0xdf),false);
  ram[0xff88]=ram[0x2100]=13;
  ram.fill(0,0xc000,0xe000);
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xc2a0]=0xe4;
  ram[0xc204]=ram[0xd00a]=0xf5;
  ram[0xc205]=ram[0xd00b]=2;
  ram[0xc454]=files.get('battles/62A5.json').row;
  for(let seed=0;seed<256;seed++){
    ram[0xc0aa]=seed;
    call(0x2ae6);
    if(call.save().registers[1]===0x75)break;
  }
  assert.equal(call.save().registers[1],0x75);
  call(0x2b14);
  call(0x4010);
  assert.deepEqual([0xd500,0xd600,0xd700].map(a=>[ram[a],ram[a+10]]),[[1,0x53],[1,0x30],[1,0xdf]]);
  // Skip combat. Keep original group counts, zero the three surviving counts.
  for(let i=0;i<3;i++)ram[0xd501+i*256]=0;
  ram[0xff8b]=1;
  ram[0xff8c]=0;
  const initial=ram.slice();
  const counts={};
  for(const before of [0xf5,0xf6,0xf7])for(let seed=0;seed<256;seed++){
    ram.set(initial);
    ram[0xc204]=ram[0xd00a]=before;
    ram[0xc0a6]=seed;
    writes.length=0;
    call(0x4292);
    assert.deepEqual(writes,ram[0xd845]?[[0xc204,ram[0xd847]]]:[]);
    const key=ram[0xd845]?ram[0xcf10].toString(16)+'-'+ram[0xc204].toString(16):'none';
    if(ram[0xd845])assert.equal(ram[0xd846],1);
    const bucket=counts[before.toString(16)]??={};
    bucket[key]=(bucket[key]??0)+1;
  }
  assert.deepEqual(counts,{
    f5:{none:109,'df-99':33,'30-a8':48,'53-12':66},
    f6:{none:109,'df-26':33,'30-35':48,'53-58':66},
    f7:{none:109,'df-5d':33,'30-6c':48,'53-8f':66}
  });
});
