import {bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline,inventory} from '../docs/viewer/maps.mjs';
import {commands,drawTiles} from '../docs/viewer/terrain.mjs';
import {raceMaps} from '../docs/viewer/race.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);

// Run fixed-bank field routines with bank 07 data. No graphics,
// interrupt timing or party graphics lookup. NPC updates are opt-in.
function field(createCpu,rom,stage,slot,direction,actors=false) {
  const ram=new Uint8Array(65536);
  const skip=new Set([0x20db,0x1ec2,0x29e2,0x32d8,0x2104,0x2155,0x212c,0x2178,
    0x2f7f,0x10,0x1a97,0x21ea]);
  // Return at the field-loop back edge and after the filtered joypad write.
  skip.add(0x1a6f);
  skip.add(0x1765);
  skip.add(0x3249); // random NPC movement
  if (!actors) skip.add(0x344b); // sprites
  let pad=0;
  const reads=[];
  function read(a) {
    if (a===0xff00) return 0xff ^ (ram[a]===0x20 ? pad>>4 : pad&15);
    if (a>=0xc600 && a<0xc700 && (a&15)===12) reads.push(a);
    if (a>=0x8000) return ram[a];
    if (a>=0x4000) {
      if (actors && ram[0x2100]===1) return rom[a];
      assert.equal(ram[0x2100],7);
      return rom[0x18000+a];
    }
    if (skip.has(a)) return 0xc9;
    return rom[a];
  }
  const call=createCpu(read,(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100,'Unexpected write '+a.toString(16));
    ram[a]=v;
  },bootSP,0,0);
  const id=[0x2d,0x37,0x38,0x39][stage];
  const p=0x1c400+4*id;
  const address=rom.readUInt16LE(p), x=rom[p+2]&63, y=rom[p+3]&63;
  assert.equal(address,raceMaps[stage]);
  const state=new Uint8Array(32);
  state[0x13]=state[0x1f]=slot;
  const terrain=commands(rom,address);
  ram.set(drawTiles(terrain,state,rom),0xd000);
  const attrs=0x1f000+32*terrain.set;
  ram.set(rom.subarray(attrs,attrs+32),0xc520);
  for(let a=0xc600;a<0xc700;a+=16) ram[a]=0x80;
  ram[0xc305]=slot;
  ram.set([id,6],0xc442);
  call(0x1bf0);
  assert.equal(ram[0xc44b]+256*ram[0xc44c],address);
  assert.deepEqual([...ram.slice(0xc42c,0xc430)],[(x-5)&255,y-4,0x50,0x40]);
  ram[0xc436]=direction;
  call(0x20c8); // Align the scroll registers without drawing the map.
  ram.fill(255,0xc442,0xc444);
  call(0x1e21);
  function finishStep() {
    let count=1; // 1FAB already advanced once during movement setup.
    while(ram[0xc43d]){
      assert.ok(++count<=16);
      call(0x391d);
    }
    return count;
  }
  function poll(buttons) {
    pad=buttons;
    call(0x1738);
    return ram[0xff89];
  }
  return {ram,call,finishStep,address,x,y,poll,reads};
}

test('Local SM83: dismount, rediscover parked dragon, remount and move',{
  skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false
},async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  for(let stage=0;stage<4;stage++) for(let slot=1;slot<=4;slot++) for(let dir=0;dir<4;dir++){
    const {ram,call,finishStep,address,x,y,poll,reads}=field(createCpu,rom,stage,slot,dir);
    const speed=16>>slot, index=slot-1, actor=0xc6f0-16*index;
    const records=ram.subarray(0xc2a9,0xc2b9);
    const riding=()=>[ram[0xc305]&15,ram[0xc430],ram[0xc43e],ram[0xc43f]];
    assert.deepEqual(riding(),[slot,1,speed,speed]);
    assert.equal(poll(1),0);
    assert.equal(poll(1),1);
    call(0x3039);
    assert.equal(ram[0xc442],5);
    assert.equal(ram[0xc443],0xf0);
    call(0x391d);
    if(stage===0 && dir===0){
      assert.deepEqual(riding(),[slot,1,speed,speed]);
      assert.ok(records.every(v=>!v));
      continue;
    }
    const expected=new Uint8Array(16);
    expected.set([address,(address>>8)|((3-index)<<6),x|(dir<<6),y|64],index*4);
    assert.deepEqual(records,expected);
    assert.deepEqual(riding(),[0,0,1,1]);
    assert.equal(finishStep(),16);
    assert.equal(ram[actor],x|0x40);
    // The map high byte is ORed into the record, including its bit 6.
    assert.ok(reads.includes(actor+12)); // Verify the read probe during placement.
    assert.equal(ram[actor+12]&15,slot<=2?8:2);
    assert.equal(ram[actor+2],y);
    assert.equal(ram[actor+9],8+index);
    assert.equal(poll(0),0);
    call(0x0171); // Observe release before the second press.
    ram[0xc436]=dir^1;
    reads.length=0;
    assert.equal(poll(1),0);
    assert.equal(poll(1),1);
    call(0x3039);
    assert.equal(ram[0xc443],0xf8);
    assert.equal(ram[0xc446],actor&255);
    call(0x391d);
    assert.equal(finishStep(),16);
    assert.equal(ram[0xc443],0xf0);
    assert.equal(ram[0xc442],8+index);
    assert.equal(ram[actor]&128,0);
    call(0x391d);
    assert.deepEqual(riding(),[slot,1,speed,speed]);
    assert.ok(ram[actor]&128);
    assert.deepEqual(reads,[]);
    assert.deepEqual(records,expected);
    ram.set([dir,0xf0],0xc442);
    call(0x391d);
    assert.equal(finishStep(),16/speed);
  }
});

test('Local SM83: sampled A input and field-loop gating',{
  skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false
},async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);

  // Unlike the isolated event test, process the tile and poll input
  // before dispatching the event. One poll per loop is a test assumption.
  for(let stage=0;stage<4;stage++) for(let slot=1;slot<=4;slot++){
    const {ram,call,poll}=field(createCpu,rom,stage,slot,3);
    assert.equal(poll(1),0);
    call(0x1a43);
    assert.equal(ram[0xc305],slot);
    assert.equal(poll(1),1);
    call(0x1a43);
    assert.equal(ram[0xc305],0);
    assert.equal(ram[0xc43d],4);
  }

  // Move right on the slowest dragon. A is visible to the filter in both
  // cases but only a held button survives the end of the scroll.
  for(const hold of [false,true]){
    const {ram,call,poll}=field(createCpu,rom,0,4,3);
    for(const key of [16,16]) {
      poll(key);
      call(0x1a43);
    }
    assert.equal(ram[0xc43d],4);
    for(let i=1;i<=15;i++){
      const input=poll(i<=2 || hold ? 1 : 0);
      if(i===2) assert.equal(input,1);
      call(0x1a43);
      assert.equal(ram[0xc774],30);
      assert.equal(ram[0xc305],4);
      assert.equal(ram[0xc43d],i===15 ? 0 : 4);
    }
    poll(hold ? 1 : 0);
    call(0x1a43);
    assert.equal(ram[0xc305],hold ? 0 : 4);
    assert.equal(ram[0xc2b7]&63,hold ? 4 : 0);
  }
});

test('Local SM83: normal actors use +0C as a one-time flag index outside the race',{
  skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false
},async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const maps=inventory(rom.subarray(0x1c000,0x20000));
  const rows=maps.flatMap(m=>m.rows);
  assert.equal(rows.length,642);
  const race=maps.filter(m=>[0x59e8,...raceMaps].includes(m.address));
  assert.equal(race.length,5);
  assert.ok(race.every(m=>m.rows.every(r=>r.type===0 || r.type===1)));
  const counts=[0,0,0];
  for(const row of rows){
    const bit=row.condition.bit;
    assert.equal(bit!=null,row.type===9 || row.type===10);
    if(bit==null) continue;
    const item=row.type===9 && row.event!==255;
    counts[item?0:row.type===9?1:2]++;
    const ram=new Uint8Array(65536);
    // Supply the RAM bit-operation stub. 051D patches its CB opcode.
    ram.set([0xcb,0,0xc9],0xc0e9);
    // Isolate one six-byte placement record followed by the list terminator.
    ram.set(rom.subarray(0x18000+row.pc,0x18000+row.pc+6),0xd000);
    ram[0xd006]=255;
    const messages=[];
    const call=createCpu(a=>{
      if(a===0x367b) return 0xc9; // graphics
      if(a===0x1b66){
        const [, ,d,e]=call.save().registers;
        messages.push((d<<8)|e);
        return 0xc9; // record dialogue requests without running the UI
      }
      if(a<0x4000) return rom[a];
      if(a<0x8000){
        assert.equal(ram[0x2100],12);
        return rom[0x2c000+a];
      }
      return ram[a];
    },(a,v)=>{
      if(a===0x2100){ram[a]=v;return;}
      assert.ok(a>=0xc000);
      ram[a]=v;
    },bootSP,0,0);
    function place(){
      const state=call.save();
      state.registers.set([0xc6,0,0xd0,0],2); // DE = actor, HL = record
      call.restore(state);
      call(0x339a);
    }
    place();
    assert.equal(ram[0xc600]&128,0);
    assert.equal(ram[0xc60c],bit);
    assert.equal(ram[0xc60a],row.type);
    function interact(){
      messages.length=0;
      const state=call.save();
      state.registers.set([row.type,row.event,0,0,0xc6,10]);
      call.restore(state);
      call(0x3104);
    }
    // Start full. Ordinary items should remain available for another attempt.
    ram.fill(0x42,0xc2b9,0xc2d9);
    const rewards=ram.slice(0xc2b9,0xc2f6);
    interact();
    if(item){
      assert.deepEqual(messages,[0x104,0x105]);
      assert.deepEqual(ram.slice(0xc2b9,0xc2f6),rewards);
      assert.ok(ram.slice(0xc306,0xc326).every(v=>!v));
      place();
      assert.equal(ram[0xc600]&128,0);
      // Last of 16 slots is now available.
      ram[0xc2d7]=255;
      interact();
      assert.deepEqual(messages,[0x107]);
      rewards[30]=row.event;
      rewards[31]=rom[0x33e80+row.event];
    }else if(row.type===10){
      assert.deepEqual(messages,[0x102]);
      rewards[32]=1;
      rewards[33+2*row.event]=1;
      rewards[34+2*row.event]=rom[0x33f80+row.event];
    }else{
      assert.deepEqual(messages,[0x103]);
    }
    assert.deepEqual(ram.slice(0xc2b9,0xc2f6),rewards);
    // Interact again before refreshing the map. No second reward.
    interact();
    assert.deepEqual(messages,[0x103]);
    assert.deepEqual(ram.slice(0xc2b9,0xc2f6),rewards);
    const flags=new Uint8Array(32);
    flags[bit>>3]=1<<(bit&7);
    assert.deepEqual([...ram.slice(0xc306,0xc326)],[...flags]);
    place();
    assert.equal(ram[0xc600],128);
  }
  assert.deepEqual(counts,[93,12,22]);
  assert.equal(new Set(rows.flatMap(r=>r.condition.bit==null?[]:[r.condition.bit])).size,127);
});

test('Local SM83: F1 and F6 field sequences',{
  skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false
},async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const {ram,call}=field(createCpu,rom,0,1,3,true);
  function run(...bytes){
    ram.set([...bytes,255],0xcb00);
    ram[0xc468]=0x70;
    ram[0xff88]=ram[0x2100]=7;
    const state=call.save();
    state.registers.set([0xcb,0],4);
    call.restore(state);
    call(0x388c);
  }
  const delta=[[0,1],[0,-1],[-1,0],[1,0]];
  for(let arg=0;arg<256;arg++){
    ram.set([24,24,80,64],0xc42c);
    run(0xf1,arg);
    const [dx,dy]=delta[arg&3],n=arg>>4;
    assert.deepEqual([...ram.slice(0xc42c,0xc430)],[24+n*dx,24+n*dy,80,64]);
    assert.equal(ram[0xc435],0);
    assert.equal(ram[0xc436],arg&3);
  }
  ram.set([24,24,80,64],0xc42c);
  run(0xf1,0x13,0xf1,0x21);
  assert.deepEqual([...ram.slice(0xc42c,0xc430)],[25,24,80,64]);
  assert.equal(ram[0xc436],3);
  for(let arg=0;arg<256;arg++) for(const pose of [1,3]){
    ram.set([24,24,80,64],0xc42c);
    ram.fill(0x80,0xc600,0xc700);
    const slot=(arg*5+3)&255, p=0xc600+16*(slot&15);
    ram.set([0x40+29,0,28,0,0,0x50|pose],p);
    // Split long movements across calls to stay within the CPU instruction budget.
    if (arg<64) run(0xf6,arg,slot);
    else {
      ram[0xc444]=slot;
      const state=call.save();
      state.registers.set([0xf6,arg]);
      call.restore(state);
      call(0x3934);
      for(let j=0;j<16*(arg>>4)+1;j++) call(0x344b);
    }
    const [dx,dy]=delta[arg&3],n=arg>>4;
    assert.deepEqual([...ram.slice(p,p+6)],[0x40+29+n*dx,0,28+n*dy,0,0,
      pose | (pose===3?16:(arg&3)<<4) | (arg&3)<<6]);
  }
  ram.fill(0x80,0xc600,0xc700);
  ram.set([29,0,28,0,0,0],0xc600);
  run(0xf6,0x13,0,0xf6,0x21,0);
  assert.deepEqual([...ram.slice(0xc600,0xc606)],[29,0,26,0,0,80]);
  run(0xf1,0x12,0xf6,0x20,0);
  assert.deepEqual([...ram.slice(0xc42c,0xc430)],[23,24,80,64]);
  assert.deepEqual([...ram.slice(0xc600,0xc606)],[29,0,28,0,0,0]);
});
