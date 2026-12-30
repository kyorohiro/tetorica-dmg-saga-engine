import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {baseline,flagCount,inventory,evaluate,transfers} from '../docs/viewer/maps.mjs';
import {interaction,movementOptions} from '../docs/viewer/movement.mjs';
import {commands,drawTiles} from '../docs/viewer/terrain.mjs';
import {dialogue} from '../docs/viewer/dialogue.mjs';
import {revisit} from '../docs/viewer/revisit.mjs';

const file='w/roms/SaGa2.gb';
function survey(check){
  const rom=readFileSync(file),values=new Uint8Array(32),bits=new Uint8Array(flagCount);
  const totals={};
  for(const map of inventory(rom.subarray(0x1c000,0x20000))){
    const rows=evaluate(map.rows,values,bits);
    if(!rows.some(r=>r.slot)) continue;
    const terrain=commands(rom,map.address),cells=drawTiles(terrain,values,rom);
    for(const actor of rows){
      if(actor!==rows.find(r=>r.slot&&r.x===actor.x&&r.y===actor.y)) continue;
      for(const [side,move] of movementOptions(rom,terrain.set,cells,rows,actor).entries()){
        const entry=interaction(rom,actor,move,side);
        if(entry.kind!=='script') continue;
        const {steps,end}=dialogue(rom,entry,values);
        if(end!=='finished'||transfers(rom,steps,values,bits).length||
          !steps.some(s=>s.after!=null||s.bit!=null)) continue;
        const result=revisit(rom,map,terrain,values,bits,actor,side,steps);
        const type=!result.next?'gone':actor.number!==result.next.number?'swap':
          result.branch?'branch':result.kind;
        check?.(rom,map,steps,result);
        totals[type]=(totals[type]??0)+1;
        if(map.address===0x4a0a && actor.number===11){
          assert.equal(result.next.number,12);
          assert.equal(result.state[1],3);
        }
        if(map.address===0x501b && actor.number===6){
          assert.deepEqual(result.branch.map(s=>[s.pc,s.value,s.pass]),[[0x4a49,0,true],[0x4a49,1,false]]);
        }
        if(map.address===0x55ba && actor.number===12) assert.equal(result.end,'counter');
      }
    }
  }
  assert.deepEqual(totals,{script:285,swap:4,gone:27,branch:20});
  assert.ok(!values.some(Boolean)&&!bits.some(Boolean));
}
test('Local re-entry after completed conversations preserves preview inputs',{skip:!existsSync(file)},()=>survey());

const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
test('Local SM83: replay progress handlers and rebuild the full placement list',{
  skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false
},async()=>{
  const {createCpu}=await import(cpu);
  const counts={};
  let checked=false;
  survey((rom,map,steps,result)=>{
    if(!checked){
      assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
      checked=true;
    }
    const ram=new Uint8Array(65536);
    ram.set([0xcb,0,0xc9],0xc0e9);
    const call=createCpu(a=>a<0x4000 ? rom[a] : a<0x8000 ?
      rom[(ram[0x2100]-1)*0x4000+a] : ram[a],(a,v)=>{
      assert.ok(a>=0xc000 || a===0x2100);
      ram[a]=v;
    },0xfffe,0,0);
    function replay(trace){
      for(const s of trace){
        if(s.id==null && s.bit==null) continue;
        assert.ok([0x12,0x13,0x14,0x15,0x18,0x40,0x4b].includes(s.op));
        counts[s.op.toString(16)]=(counts[s.op.toString(16)]??0)+1;
        ram[0x2100]=ram[0xff88]=s.bank;
        ram.set([(s.pc+1)&255,(s.pc+1)>>8],0xffa2);
        // 4B shares the 18 bit setter. Skip the following text lookup.
        call(rom.readUInt16LE(0x13d7+2*(s.op===0x4b?0x18:s.op)));
        if(s.op===0x15) assert.equal(ram[0xffa2]+256*ram[0xffa3],s.pc+(s.pass?3:7));
      }
    }
    replay(steps);
    for(const [i,v] of result.state.entries())
      assert.equal((ram[0xc2f6+(i>>1)]>>(i%2?0:4))&15,v);
    for(const [i,v] of result.flags.entries())
      assert.equal((ram[0xc306+(i>>3)]>>(i&7))&1,v);
    const pc=map.rows[0].pc;
    ram[0x2100]=ram[0xff88]=7;
    const regs=call.save();
    regs.registers.set([0xc6,0,pc>>8,pc&255],2);
    call.restore(regs);
    call(0x339a);
    const slots=[];
    for(let p=0xc600;p<0xc700;p+=16){
      if(!(ram[p]&128)) slots.push([ram[p]&63,ram[p+2]&63,ram[p+9],ram[p+10]]);
    }
    assert.deepEqual(slots,evaluate(map.rows,result.state,result.flags).filter(r=>r.slot)
      .map(r=>[r.x,r.y,r.event,r.type]));
    if(result.steps) replay(result.steps);
  });
  assert.deepEqual(counts,{'12':34,'13':5,'14':68,'15':73,'18':200,'4b':528});
});
