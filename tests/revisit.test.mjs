import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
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
        check?.(rom,map,steps,result,{actor,side,move,terrain,values,bits});
        totals[type]=(totals[type]??0)+1;
        if(map.address===0x4a0a && actor.number===11){
          assert.equal(result.next.number,12);
          assert.equal(result.state[1],3);
        }
        if(map.address===0x501b && actor.number===6){
          assert.deepEqual(result.branch.map(s=>[s.pc,s.value,s.pass]),[[0x4a49,0,true],[0x4a49,1,false]]);
        }
        if(map.address===0x55ba && result.end==='counter'){
          assert.deepEqual(result.alternatives.map(a=>[a.value,a.steps[0].pc,a.steps.at(-1).pc]),
            [[47,0x5f60,0x4b13],[48,0x5f64,0x4b13]]);
          assert.equal(result.steps.at(-1).counter,undefined);
        }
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
    },bootSP,0,0);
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

test('Local SM83: A button selects dialogue and follows changed branches on re-entry',{
  skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false
},async()=>{
  const {createCpu}=await import(cpu);
  const paths=[0,0];
  let entries=0, absent=0, decisions=0, calls=0, texts=0, pending=0, names=0;
  survey((rom,map,steps,result,{actor,side,move,terrain,values,bits})=>{
    function visit(state,flags,target,trace,counter){
      const ram=new Uint8Array(65536);
      ram.set([0xcb,0,0xc9],0xc0e9);
      seedDialogueStack(ram);
      ram[0xff88]=ram[0x2100]=7;
      state.forEach((v,i)=>ram[0xc2f6+(i>>1)]|=v<<(i%2?0:4));
      flags.forEach((v,i)=>ram[0xc306+(i>>3)]|=v<<(i&7));
      if(counter!=null) ram[0xc2d9]=counter;
      ram.set(drawTiles(terrain,state,rom),0xd000);
      const attrs=0x1f000+terrain.set*32;
      ram.set(rom.subarray(attrs,attrs+32),0xc520);
      ram.set([move.x-5,move.y-4,80,64],0xc42c);
      ram[0xc436]=side^1;
      ram.fill(255,0xc442,0xc444);
      const stop=Error('script checkpoint');
      const fetched=[];
      const decisionsSeen=[], returns=[];
      let returning, comparison, inText=false;
      let searched=false, slot, entry;
      const call=createCpu(a=>{
        if(a===0x710) entry=[ram[0x2100],ram[0xffa2]+256*ram[0xffa3]];
        if(a===0xbdc) decisionsSeen.push({id:call.save().registers[3]&31}); // E before 063E
        if(a===0xbdf) decisionsSeen.at(-1).value=call.save().registers[7];
        if(a===0xbed){ // CP B after loading C2D9
          const r=call.save().registers;
          comparison=[r[7],r[0]];
        }
        if(a===0x1570){
          assert.equal(ram[0xc71d],3);
          assert.deepEqual(ram.slice(0xc785,0xc78d),new Uint8Array(rom.subarray(0x3ee58,0x3ee60)));
          names++;
        }
        if(a===0x1573) inText=true;
        if(a===0x158a){
          returning=0x4b;
          inText=false;
        }
        if(a===0x89a) returning=0x19;
        if(a===0x711){ // RST 30 returned the opcode in A
          const op=call.save().registers[7];
          fetched.push([...entry,op]);
          if(returning){
            returns.push([returning,...entry,ram[0xc77d]]);
            assert.equal(ram[0xc779]+256*ram[0xc77a],0xcca0+4*ram[0xc77d]);
            returning=null;
          }
          if(!result.branch || (op===0x1a && counter==null) || ((op===0 || op===0x0e) && ram[0xc77d]===1 && !inText)) throw stop;
          assert.ok(fetched.length<2048);
        }
        // Skip glyphs, line breaks, name output, input waits and field redraw.
        // Exclude the name buffer display (1570), refresh (10) and party setup (38).
        if([0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x3c93,0x1570,0xcd3,0xf48].includes(a)) return 0xc9;
        if(a===0x3077){
          const r=call.save().registers;
          slot=256*r[4]+r[5]; // HL returned by 3183
        }
        if(a===0x3183) searched=true;
        if(a===0x29e2) return 0xc9; // skip player drawing
        return a<0x4000 ? rom[a] : a<0x8000 ? rom[(ram[0x2100]-1)*0x4000+a] : ram[a];
      },(a,v)=>{
        assert.ok(a>=0xc000 || a===0x2100);
        ram[a]=v;
      },bootSP,0,0);
      const pc=map.rows[0].pc;
      const regs=call.save();
      regs.registers.set([0xc6,0,pc>>8,pc&255],2);
      call.restore(regs);
      call(0x339a);
      call(0x1e6c);
      call(0x32d8);
      ram[0xff89]=1;
      call(0x3039);
      const label=map.address.toString(16)+' #'+actor.number+' side '+side;
      assert.equal(searched,!!target,label);
      if(!target){
        absent++;
        return;
      }
      assert.deepEqual([ram[0xc442],ram[0xc443]],[target.event,target.type],label);
      assert.equal(slot,0xc600+(target.slot-1)*16,label);
      const pose=ram[slot+5];
      assert.equal((pose>>4)&3,target.pose===3?target.direction:side,label);
      assert.throws(()=>call(0x391d),e=>e===stop,label);
      const expected=[], stack=[], resumes=[];
      for(const step of trace){
        const {bank,pc,op}=step;
        expected.push([bank,pc,op]);
        if(!result.branch) break;
        if((op===0x19 && (step.type<4 || step.notification)) || op===0x4b) stack.push(op);
        if(step.resume){
          const caller=stack.pop();
          resumes.push([caller,step.resume.bank,step.resume.pc,1+stack.filter(op=>op===0x19).length]);
        }
        for(let i=1;op>=0x4e && i<(step.run?.length??1);i++)
          expected.push([bank,pc+i,rom[(bank-1)*0x4000+pc+i]]);
      }
      assert.deepEqual(fetched,expected,label);
      if(result.branch){
        assert.deepEqual(decisionsSeen,trace.filter(s=>s.op===0x15).map(({id,value})=>({id,value})),label);
        assert.deepEqual(returns,resumes,label);
        assert.deepEqual(stack,trace.at(-1).op===0x1a?[0x19]:[],label);
        if(counter!=null){
          const high=counter>=48;
          assert.deepEqual(comparison,[counter,48],label);
          assert.deepEqual(fetched[4],[10,high?0x5f64:0x5f60,high?0x72:0x19],label);
          assert.deepEqual(returns,high?[[0x19,11,0x4b13,1]]:
            [[0x19,10,0x5f63,2],[0x19,11,0x4b13,1]],label);
          assert.deepEqual(fetched.at(-1),[11,0x4b13,0],label);
          paths[Number(high)]++;
          return;
        }
        pending+=stack.length;
        texts+=returns.filter(([op])=>op===0x4b).length;
        decisions+=decisionsSeen.length;
        calls+=returns.filter(([op])=>op===0x19).length;
      }
      entries++;
    }
    visit(values,bits,actor,steps);
    visit(result.state,result.flags,result.next,result.steps);
    if(result.end==='counter' && map.address===0x55ba){
      const entry=interaction(rom,result.next,move,side,result.state[31]);
      for(let counter=0;counter<256;counter++){
        const run=dialogue(rom,entry,result.state,[counter]);
        assert.equal(run.end,'finished');
        visit(result.state,result.flags,result.next,run.steps,counter);
      }
    }
  });
  assert.deepEqual(paths,[6*48,6*208]);
  assert.deepEqual({entries,absent,decisions,calls,texts,pending,names},
    {entries:645,absent:27,decisions:62,calls:61,texts:51,pending:6,names:8});
});
