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

// JP Rev 0 experiments in tests/item_runtime.test.mjs. These are inputs to
// separate script previews, not a simulated route between the maps.
export function partyTransitions(files,rom) {
  for(const [map,type,number,initial,battle,approach] of [
    ['524A',1,0x76,{4:1}],
    ['524A',1,0xec,{0:5,4:2},true],
    ['547F',1,0x93,{4:5}],
    // tests/travel_42.test.mjs checks the terrain trigger before NPC 3.
    ['54FE',0,9,{0:6,4:5,6:5},true,'地形 (17,9) · 05:ED から左10、上5で起動。状態 07 が 0〜2 なら加入処理へ。'],
    ['54FE',1,0x98,{0:6,4:5,6:5},true,'NPC 3 (17,6) · 状態 07 が 0〜1 で配置。05:ED からの徒歩では地形が先に起動。床1マスを替えた試験で会話を確認。'],
    ['6010',0,0x85,{4:7,6:5,7:6,14:8},true]
  ]) {
    const events=files.get('events/'+map+'.json');
    const eventIndex=events?.findIndex(e=>e.type===type && e.number===number);
    const entry=events?.[eventIndex]?.entry;
    if(entry?.kind!=='script') continue;
    const answers=battle?[0]:[],inputs=battle?['battle']:[];
    const {steps}=dialogue(rom,entry,Object.assign(new Uint8Array(32),initial),answers);
    const selection=steps.filter(s=>s.id===0 && s.after!=null || s.member!=null || s.encounter!=null);
    const transitions=selection.filter(s=>s.id===0);
    const route={map,eventIndex,approach,event:hex(type)+':'+hex(number),initial,answers,inputs,
      selection:selection.map(({bank,pc})=>({bank,pc})),
      timeline:selection.map(({value,after,member,encounter})=>({value,after,member,encounter}))};
    for(const state of new Set(transitions.flatMap(s=>[s.value,s.after]))) {
      const member=files.get('party/'+hex(state)+'.json');
      if(member) (member.transitions??=[]).push({...route,returnState:state});
    }
  }
}
