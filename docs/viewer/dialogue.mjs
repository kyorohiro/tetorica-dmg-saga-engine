import {scriptEntry} from './movement.mjs';
import {hex} from './maps.mjs';
import {textRun} from './text.mjs';

export const dialogueLimit=512;

// Japanese Rev 0. Window $45 has a four-byte header, then 17 selectable rows.
export function musicChoices(rom) {
  const base=10*0x4000;
  const pointer=base+0x70a0+2*0x45;
  let pc=(rom[pointer]|rom[pointer+1]<<8)+4;
  const rows=[];
  while(rows.length<17 && pc>=0x4004 && pc+4<0x8000){
    if(rows.length && rom[base+pc++]!==6) break;
    const at=base+pc;
    if(rom[at]!==2 || rom[at+1]!==0x2e || rom[at+2]!==1) break;
    const run=textRun(rom,11,pc+3);
    const value=rom[0x3faee+rows.length];
    if(!run.length || value==null) break;
    rows.push({name:run.text,value});
    pc+=3+run.length;
  }
  return rows.length===17 && rom[base+pc]===0 ? rows : [];
}

// 388C reads a stream starting at the type byte, independent of text decoding.
// Keep the event cursor local until the whole stream has a known return point.
function fieldEvents(rom, step, counters) {
  const events=step.events=[];
  let pc=step.pc+1;
  const base=(step.bank-1)*0x4000;
  const fits=n=>pc+n<=0x8000 && base+pc+n<=rom.length;
  for (;;) {
    if (events.length>=128) return 'fieldLimit';
    if (!fits(1)) return 'boundary';
    const type=rom[base+pc];
    if (type===0xff) {
      step.terminator=pc++;
      break;
    }
    const size=type===0xf5 || type===0xf6 ? 3 : 2;
    if (!fits(size)) return 'boundary';
    const arg=rom[base+pc+1], event={pc,type,arg};
    events.push(event);
    if (size===3) event.extra=rom[base+pc+2];
    pc+=size;
    if (type===5 || type===6 || type===0x0e) {
      if (type===6 && arg===255) event.saved=true;
      else event.destination=(type===5 ? 0x4000 : type===6 ? 0x4400 : 0x6f80)+4*arg;
    } else if (type===0x0d && (arg===0x9e || arg===0x9f)) {
      event.temporary=true;
      event.destination=0x4400+4*arg;
    } else if (type===7) {
      event.writes=arg<0x40 ? [[0xffb0,arg],[0xc31a,arg]] :
        arg<0x80 ? [[0xffb1,arg-0x40]] : [[0xffb2,arg-0x80]];
    } else if (type===0x0a) {
      // 3F4E. Only the 14 two-byte slots cleared at 3FBF are modeled.
      if (arg>=14) return 'exception';
      event.slot=0xc2da+2*arg;
      if (counters.has('C2D9')) counters.set('C2D9',(counters.get('C2D9')+1)&255);
    } else if (type===0x0b) {
      // 3F28 retries 01:06 until a slot is freed, then joins 3EF6.
      // No inventory snapshot here. Only follow the completed handoff.
      if (arg===0xff) return 'exception';
      const usesAddress=0x7e80+arg;
      const at=0x2c000+usesAddress;
      if (at>=rom.length) return 'boundary';
      event.item={usesAddress,uses:rom[at],name:textRun(rom,15,0x6640+8*arg,8).text.trimEnd()};
    } else if (type===0xf7) {
      event.writes=[[0xc43b,arg&0x30]];
    } else if (type===0xf0) {
      if (arg===0x0c || arg===0x12) {
        event.effect=arg===0x0c?'画面揺れ':'パレット反転';
        event.writes=[[0xffb2,arg===0x0c?0x27:0x18]];
      }
      if (arg>=8 && arg<=11) {
        event.vehicle=arg-7;
        event.record=0xc2a9+4*(arg-8);
        const mask=8>>(arg-8);
        event.writes=[[0xc430,1],[0xc43e,mask],[0xc43f,mask]];
      }
      if (arg===0x17 || arg===0x18) {
        const value=arg===0x17 ? 0 : 0x4e;
        event.writes=[[0xc2d9,value]];
        counters.set('C2D9',value);
      }
      if (arg<4) continue;
    } else if (type>=0xf1 && type<=0xf6) {
      continue;
    } else return 'exception';
    break;
  }
  step.fieldReturn=pc;
  return null;
}

// One display block per 0B input wait or 0D window close. No persistent writes.
const controls=new Map([[5,'advance'],[6,'newline'],[11,'wait'],[13,'close'],[49,'noop']]);
export function dialogue(rom, entry, values, answers=[]) {
  let decision=0;
  const counters=new Map();
  const state=values.slice(), steps=[], stack=[];
  let {bank,pc}=entry;
  let origin=entry;
  function enter(next) {
    const matches=e=>e.bank===next.bank && e.pc===next.pc;
    if (matches(origin) || stack.some(frame=>matches(frame.origin))) return false;
    stack.push({bank,pc,origin});
    origin=next;
    bank=next.bank;
    pc=next.pc;
    return true;
  }
  for (let i=0;i<dialogueLimit;i++) {
    const offset=(bank-1)*0x4000+pc;
    if (pc<0x4000 || pc>=0x8000 || offset>=rom.length) return {steps,end:'boundary'};
    const op=rom[offset], step={bank,pc,op};
    steps.push(step);
    if (op>=0x4e) {
      step.run=textRun(rom,bank,pc);
      pc+=step.run.length;
      continue;
    }
    if (op===0 || op===0x0e) {
      // 0B28 exits the current interpreter loop. 089A restores the caller.
      const caller=stack.pop();
      if (!caller) return {steps,end:'finished'};
      if (origin.relic!=null || origin.itemId!=null) step.notificationEnd=true;
      ({bank,pc,origin}=caller);
      step.resume={bank,pc};
      continue;
    }
    if (controls.has(op)) {
      step.control=controls.get(op);
      pc++;
      continue;
    }
    // 0DF7 advances the print cursor, without writing glyphs.
    if (op===0x36) {
      if (pc+2>0x8000 || offset+2>rom.length) return {steps,end:'boundary'};
      step.advance=rom[offset+1];
      pc+=2;
      continue;
    }
    // 0FE5 dispatches the next command with C77B set. Only follow known forms.
    if (op===0x20 || op===0x1f || op===0x21) {
      const prefix=op===0x20 ? 1 : 0;
      const fits=n=>pc+n<=0x8000 && offset+n<=rom.length;
      if (!fits(prefix+1)) return {steps,end:'boundary'};
      const cmd=rom[offset+prefix];
      step.command=cmd;
      if (cmd!==0x1f && cmd!==0x21) return {steps,end:'unsupported'};
      if (!fits(prefix+2)) return {steps,end:'boundary'};
      const arg=rom[offset+prefix+1];
      step.arg=arg;
      if (cmd===0x1f) {
        // 100B selects a RAM field. No party or save data is loaded.
        if (arg>=10) return {steps,end:'unsupported'};
        step.source=arg<5 ? 'パーティー順 '+(arg+1) : '$'+hex(0xc200+(arg-5)*32);
        step.placeholder='〔名前 '+step.source+'〕';
        pc+=prefix+2;
      } else {
        if (arg<0x14) return {steps,end:'unsupported'};
        if (!fits(prefix+3)) return {steps,end:'boundary'};
        const id=rom[offset+prefix+2];
        const address=0x6ec0+id*8, start=0x38000+address;
        if (start+8>rom.length) return {steps,end:'boundary'};
        step.source='0F:'+hex(address);
        // 15B1 leaves internal FF spaces intact, trimming only trailing padding.
        let n=8;
        if (prefix) while (n && rom[start+n-1]===0xff) n--;
        step.run=textRun(rom,15,address,n);
        if (step.run.length!==n) return {steps,end:'unsupported'};
        pc+=prefix+3;
      }
      continue;
    }
    // 109F / 10D4. A standalone notification does not provide C71D.
    if (op===0x1c || op===0x22) {
      if (pc+2>0x8000 || offset+2>rom.length) return {steps,end:'boundary'};
      const relic=op===0x1c, arg=rom[offset+1];
      const literal=!relic && arg===0xff;
      if (!literal && arg!==(relic?0x20:0)) return {steps,end:'unsupported'};
      const size=literal?3:2;
      if (pc+size>0x8000 || offset+size>rom.length) return {steps,end:'boundary'};
      const id=literal?rom[offset+2]:relic?origin.relic:origin.itemId;
      const name=relic?'秘宝名':'アイテム名';
      step.command=op;
      step.arg=arg;
      step.source=name+(literal?' 固定番号':' C71D');
      if (id==null) {
        step.placeholder='〔'+step.source+'〕';
      } else {
        const address=(relic?0x6e40:0x6640)+8*id;
        if (0x38000+address+8>rom.length) return {steps,end:'boundary'};
        step.source+=' = '+hex(id)+' → 0F:'+hex(address);
        step.run=textRun(rom,15,address,8);
        if (step.run.length!==8) return {steps,end:'unsupported'};
      }
      pc+=size;
      continue;
    }
    if (op===0x32) {
      if (pc+2>0x8000 || offset+2>rom.length) return {steps,end:'boundary'};
      if (rom[offset+1]!==0x13) return {steps,end:'unsupported'};
      step.arg=0x13;
      step.source='持ち物の選択（FF は再入力、選択完了を仮定）';
      pc+=2;
      continue;
    }
    if (op===0x10) {
      // 0CD3 calls 1909 (333C) and then 068F. Neither consumes a script byte.
      step.control='refresh';
      pc++;
      continue;
    }
    // 0C28 jumps to 0200 after the input wait, even inside a nested call.
    if (op===0x4d) return {steps,end:'restart'};
    if (op===0x3e) {
      step.control='partyUpdate';
      step.includeFifth=Boolean(state[0]);
      pc++;
      continue;
    }
    if (op===0x3f) {
      if (pc+3>0x8000 || offset+3>rom.length) return {steps,end:'boundary'};
      // 0F78 reads C then B for 01:5027. Party RAM is outside this preview.
      step.amount=rom[offset+1] | rom[offset+2]<<8;
      pc+=3;
      continue;
    }
    if (op===0x11) {
      if (pc+2>0x8000 || offset+2>rom.length) return {steps,end:'boundary'};
      // 0CD9 calls 068F twice before decrementing the 8-bit loop counter.
      step.updates=2*(rom[offset+1] || 256);
      pc+=2;
      continue;
    }
    if (op===0x38) {
      // 0F48 selects slot 4, initializes it and copies four bytes into C280.
      const index=state[0]??0;
      step.member=0xe0+index;
      step.nameAddress=0x6610+4*index;
      pc++;
      continue;
    }
    if (op===0x4a) {
      step.writes=[[0xc765,3],[0xc31b,6]];
      pc++;
      continue;
    }
    if (op===0x46) {
      step.order=0xe4;
      pc++;
      continue;
    }
    if (op===0x17) {
      if (pc+2>0x8000 || offset+2>rom.length) return {steps,end:'boundary'};
      // 0B8B searches pairs in party records and C2B9. No save RAM is loaded.
      step.search=rom[offset+1];
      step.members=state[0] ? 5 : 4;
      const found=answers[decision++];
      if (found!==0 && found!==1) return {steps,end:'search'};
      step.skip=found ? 0 : 4;
      pc+=2+step.skip;
      continue;
    }
    if (op===0x34) {
      // 00:0F9F saves the cursor before calling 01:5006. No inline operand.
      if (answers[decision++]!==0) return {steps,end:'creation'};
      step.creationComplete=true;
      pc++;
      continue;
    }
    if (op===0x4c) {
      step.writes=[[0xc354,0xff]];
      pc++;
      continue;
    }
    if (op===0x47) {
      // 00:0FC7 consumes the menu result, not a script operand.
      step.field='FF8C';
      const index=answers[decision++];
      if (!Number.isInteger(index) || index<0 || index>255) return {steps,end:'selection'};
      step.selection=index;
      if (index!==255) {
        step.lookup=0x7aee+index;
        const source=14*0x4000+step.lookup;
        if (source>=rom.length) return {steps,end:'boundary'};
        step.selectedValue=rom[source];
      }
      pc++;
      continue;
    }
    if (op===0x44) {
      // 00:0C08 reads FF B0 anew. Zero is a comparison operand too.
      if (pc+2>0x8000 || offset+2>rom.length) return {steps,end:'boundary'};
      step.field='FFB0';
      step.threshold=rom[offset+1];
      const value=answers[decision++];
      if (!Number.isInteger(value) || value<0 || value>255) return {steps,end:'counter'};
      step.counter=value;
      step.skip=value===step.threshold ? 0 : 4;
      pc+=2+step.skip;
      continue;
    }
    if (op===0x1a || op===0x45) {
      if (pc+2>0x8000 || offset+2>rom.length) return {steps,end:'boundary'};
      // 0BE7 increments B before CP B. 0C10 compares directly and skips on carry.
      step.field=op===0x1a ? 'C2D9' : 'C2A1';
      step.threshold=(rom[offset+1]+(op===0x1a ? 1 : 0))&255;
      if (step.threshold && !counters.has(step.field)) {
        const value=answers[decision++];
        if (!Number.isInteger(value) || value<0 || value>255) return {steps,end:'counter'};
        counters.set(step.field,value);
      }
      step.counter=counters.get(step.field);
      const atLeast=step.threshold===0 || step.counter>=step.threshold;
      step.skip=atLeast===(op===0x1a) ? 4 : 0;
      pc+=2+step.skip;
      continue;
    }
    if (op===0x16) {
      // 1490 retries FF. 0C19 skips four bytes for a nonzero return.
      const answer=answers[decision++];
      if (answer!==0 && answer!==1) return {steps,end:'choice'};
      step.skip=answer*4;
      pc+=1+step.skip;
      continue;
    }
    if (op===0x37) {
      // 00:0BFD checks C763. Only the immediately preceding normal return proves zero.
      const prev=steps.at(-2);
      if (!prev?.returned || prev.bank!==bank || prev.pc+2!==pc) return {steps,end:'battleStatus'};
      step.checkBattle=true;
      pc++;
      continue;
    }
    if (op===0x09) {
      if (pc+2>0x8000 || offset+2>rom.length) return {steps,end:'boundary'};
      const id=rom[offset+1];
      step.encounter=id;
      if (id!==0xff) {
        step.record=0x6c70+5*(id&127);
        step.variant=step.record+(id&128 ? 4 : 3);
        const flags=rom[12*0x4000+step.variant];
        if(flags!=null) step.escapeBlocked=Boolean(flags&0x20);
      }
      // 0F11 only returns directly to the caller for C763 == 0.
      if (answers[decision++]!==0) return {steps,end:'battle'};
      step.returned=true;
      pc+=2;
      continue;
    }
    // 00:0F83 subtracts a zero-extended price, clamping at zero.
    // The balance is not needed to determine the continuation.
    if (op===0x33) {
      if (pc+3>0x8000 || offset+3>rom.length) return {steps,end:'boundary'};
      step.price=rom[offset+1]+256*rom[offset+2];
      pc+=3;
      continue;
    }
    if (op===0x18 || op===0x40 || op===0x4b) {
      if (pc+2>0x8000 || offset+2>rom.length) return {steps,end:'boundary'};
      const arg=rom[offset+1];
      step.bit=arg;
      step.bitValue=op===0x40 ? 0 : 1;
      step.bitAddress=0xc31d+(arg>>3);
      pc+=2;
      if (op!==0x4b) continue;
      const table=0x4270+arg*2, at=0x38000+table;
      if (at+2>rom.length) return {steps,end:'boundary'};
      const target=rom[at] | rom[at+1]<<8;
      Object.assign(step,{table,target});
      if (target<0x4000 || target>=0x8000) return {steps,end:'invalid'};
      const next={bank:15,pc:target};
      if (!enter(next)) return {steps,end:'revisit'};
      continue;
    }
    if (![0x12,0x13,0x14,0x15,0x19].includes(op)) return {steps,end:'unsupported'};
    const size=op<0x14 ? 2 : 3;
    if (pc+size>0x8000 || offset+size>rom.length) return {steps,end:'boundary'};
    const a=rom[offset+1], b=rom[offset+2];
    pc+=size;
    if (op===0x19) {
      Object.assign(step,{type:a,event:b});
      if (a>4) {
        const stop=fieldEvents(rom,step,counters);
        if (stop) return {steps,end:stop};
        const mount=step.events.find(e=>e.vehicle);
        if (mount) {
          Object.assign(step,{id:31,value:state[31],after:mount.vehicle});
          state[31]=mount.vehicle;
        }
        pc=step.fieldReturn;
        const reward=step.events.find(e=>e.type===0x0a || e.item);
        if (reward) {
          const next=scriptEntry(rom,1,reward.item?7:2);
          if (next.kind!=='script') return {steps,end:next.kind};
          step.notification=reward.item ? {...next,itemId:reward.arg} : {...next,relic:reward.arg};
          if (!enter(step.notification)) return {steps,end:'revisit'};
        }
        continue;
      }
      const next=scriptEntry(rom,a,b);
      if (next.kind!=='script') return {steps,end:next.kind};
      if (!enter(next)) return {steps,end:'revisit'};
      continue;
    }
    const id=a&31, value=state[id];
    Object.assign(step,{id,value});
    if (op===0x15) {
      const min=b>>4,max=b&15,pass=value>=min && value<=max;
      Object.assign(step,{min,max,pass});
      if (!pass) pc+=4;
    } else {
      state[id]=op===0x12 ? Math.min(15,value+1) : op===0x13 ? Math.max(0,value-1) : b&15;
      step.after=state[id];
    }
  }
  return {steps,end:'limit'};
}

export function dialogueBlocks(steps) {
  const blocks=[];
  let text='';
  for (const step of steps) {
    if (step.notification || step.notificationEnd) {
      if (text.trim()) blocks.push(text);
      text='';
    }
    if (step.advance) text+='　'.repeat(step.advance);
    if (step.placeholder) text+=step.placeholder;
    if (step.run) text+=step.run.text;
    if (step.control==='advance') text+='\n';
    if (step.control==='newline') text+='\n\n';
    if (step.control==='wait' || step.control==='close' || step.op===0x16 || step.op===0x09) {
      if (text.trim()) blocks.push(text);
      text='';
    }
  }
  if (text.trim()) blocks.push(text);
  return blocks;
}

// Only expose terrain scripts whose two branches are simple transfers.
// An arbitrary dialogue may need user input, state changes or battle results.
export function terrainBranch(rom,entry,values) {
  if (!entry || entry.type>3) return;
  const start=scriptEntry(rom,entry.type,entry.arg);
  if (start.kind!=='script' || start.pc+11>0x8000) return;
  const p=(start.bank-1)*0x4000+start.pc;
  if (rom[p]!==0x15 || ![3,7].every(i=>rom[p+i]===0x19 &&
      [5,6].includes(rom[p+i+1]) && [0,14].includes(rom[p+i+3]))) return;
  const {steps,end}=dialogue(rom,start,values);
  if (end!=='finished' || steps.length!==3) return;
  const [check,call]=steps;
  const event=call.events[0];
  const target=event.saved ? undefined : rom[0x18000+event.destination]+256*rom[0x18001+event.destination];
  return {check,call,event:{...event,target}};
}

// Replay each entry with at most one nonzero starting state and six responses.
export function* eventRoutes(rom,entry,{battleIndex=false}={}) {
  const tried=new Set();
  const queue=[{initial:{},answers:[],inputs:[]}];
  for(const route of queue){
    const {initial,answers,inputs}=route;
    const {steps,end}=dialogue(rom,entry,Object.assign(new Uint8Array(32),initial),answers);
    yield {...route,steps,end};
    if(!Object.keys(initial).length) for(const s of steps){
      if(s.op!==0x15 || s.min>s.max) continue;
      // A battle can sit outside the accepted range (e.g. state 1F).
      const value=s.pass?s.max+1:s.min;
      if(s.pass && !battleIndex || value>15) continue;
      const key=s.id+':'+value;
      if(!tried.has(key)) queue.push({initial:{[s.id]:value},answers:[],inputs:[]});
      tried.add(key);
    }
    if(answers.length>=6) continue;
    const last=steps.at(-1);
    const counter=battleIndex && end==='counter';
    const options=counter ? [last.threshold,last.op===0x44?last.threshold^1:last.threshold-1]
      : {choice:[0,1],search:[0,1],battle:[0],creation:[0]}[end];
    for(const value of options??[]) queue.push({initial,answers:[...answers,value],inputs:[...inputs,counter?last.field:end]});
  }
}
