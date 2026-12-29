import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline} from '../docs/viewer/maps.mjs';
import {commands,drawTiles} from '../docs/viewer/terrain.mjs';
import {raceMaps} from '../docs/viewer/race.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);

// Run the fixed-bank field routines only. No cartridge banking, graphics,
// interrupt timing, party graphics lookup or moving NPCs.
function field(createCpu,rom,stage,slot,direction) {
  const ram=new Uint8Array(65536);
  const skip=new Set([0x20db,0x1ec2,0x29e2,0x32d8,0x2104,0x2155,0x212c,0x2178,
    0x2f7f,0x10,0x1a97,0x21ea]);
  function read(a) {
    if (a>=0x8000) return ram[a];
    if (a>=0x4000) throw Error('Unexpected banked read '+a.toString(16));
    if (skip.has(a)) return 0xc9;
    if (a>=0x171 && a<=0x173) return [0x3e,1,0xc9][a-0x171]; // A pressed
    return rom[a];
  }
  const call=createCpu(read,(a,v)=>{
    assert.ok(a>=0xc000,'Unexpected write '+a.toString(16));
    ram[a]=v;
  },0xd000,0,0);
  const p=0x1c400+4*[0x2d,0x37,0x38,0x39][stage];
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
  ram.set([x-5,y-4,0x50,0x40],0xc42c);
  ram.set([address,address>>8],0xc44b);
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
  return {ram,call,finishStep,address,x,y};
}

test('Local SM83: dismount, rediscover parked dragon, remount and move',{
  skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false
},async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  for(let stage=0;stage<4;stage++) for(let slot=1;slot<=4;slot++) for(let dir=0;dir<4;dir++){
    const {ram,call,finishStep,address,x,y}=field(createCpu,rom,stage,slot,dir);
    const speed=16>>slot, index=slot-1, actor=0xc6f0-16*index;
    const records=ram.subarray(0xc2a9,0xc2b9);
    const riding=()=>[ram[0xc305]&15,ram[0xc430],ram[0xc43e],ram[0xc43f]];
    assert.deepEqual(riding(),[slot,1,speed,speed]);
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
    assert.equal(ram[actor+12]&15,slot<=2?8:2);
    assert.equal(ram[actor+2],y);
    assert.equal(ram[actor+9],8+index);
    ram[0xc436]=dir^1;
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
    assert.deepEqual(records,expected);
    ram.set([dir,0xf0],0xc442);
    call(0x391d);
    assert.equal(finishStep(),16/speed);
  }
});
