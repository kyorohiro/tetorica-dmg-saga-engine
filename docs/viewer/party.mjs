import {dialogue} from './dialogue.mjs';
import {hex} from './maps.mjs';
import {textRun} from './text.mjs';

// JP Rev 0, command 38. State 00 selects a name independently of the species.
export function fifthMember(rom,state) {
  if(!Number.isInteger(state)||state<1||state>11) throw RangeError('Expected state 01–0B');
  const id=0xe0+state, pc=0x6f80+10*id, namePC=0x6610+4*state;
  const at=0x30000+pc;
  const type=rom[at]>>4, hp=rom[at+2]+256*rom[at+3];
  const equipmentPC=rom[at+8]+256*rom[at+9];
  const slots=Array.from({length:1+(rom[at]&7)},(_,i)=>{
    const item=rom[0x30000+equipmentPC+i];
    const countPC=0x7e80+item, raw=rom[0x2c000+countPC];
    return {item,countPC,uses:type===3 && raw!==254?raw>>1:raw};
  });
  return {state,id,pc,namePC,name:textRun(rom,15,namePC,4).text.trimEnd(),
    hp,type,stats:Array.from(rom.slice(at+4,at+8)),equipmentPC,slots};
}

export function indexRecruitments(files,rom) {
  const members=new Map();
  for(const [path,m] of files) if(path.startsWith('party/')){
    m.recruitments=[];
    members.set(m.id,m);
  }
  for(const [path,events] of files) if(path.startsWith('events/')){
    events.forEach(({entry,type,number},eventIndex)=>{
      if(entry.kind!=='script') return;
      const found=new Set();
      // Try one observed range boundary at a time. Never assume a member
      // was recruited just because a preview started with state 00 set.
      const tried=new Set();
      const queue=[{initial:{},answers:[],inputs:[]}];
      for(const {initial,answers,inputs} of queue){
        const {steps,end}=dialogue(rom,entry,Object.assign(new Uint8Array(32),initial),answers);
        let selection=[];
        for(const s of steps) {
          if(s.op===0x15 && !s.pass && !Object.keys(initial).length && s.min<=s.max) {
            const key=s.id+':'+s.min;
            if(!tried.has(key)) queue.push({initial:{[s.id]:s.min},answers:[],inputs:[]});
            tried.add(key);
          }
          if(s.id===0 && s.after!=null) {
            if(s.op===0x14) selection=[];
            if(s.op===0x14 || selection.length) selection.push({bank:s.bank,pc:s.pc,state:s.after});
          }
          if(s.op!==0x38 || selection.at(-1)?.state!==s.member-0xe0 || !members.has(s.member) || found.has(s.member)) continue;
          const changes=steps.filter(step=>step.id!==0 && step.after!=null && step.value!==step.after)
            .map(({id,value,after})=>({id,value,after}));
          members.get(s.member).recruitments.push({map:path.slice(7,11),eventIndex,event:hex(type)+':'+hex(number),
            initial,answers,inputs,changes,selection:selection.slice(),bank:s.bank,pc:s.pc});
          found.add(s.member);
        }
        if(answers.length>=6) continue;
        const options={choice:[0,1],search:[0,1],battle:[0],creation:[0]}[end];
        for(const value of options??[]) queue.push({initial,answers:[...answers,value],inputs:[...inputs,end]});
      }
    });
  }
}
