import {encodeProject,maxMaps} from './project.mjs';
import {stateIds,fieldKeys} from './field.mjs';
import {ferry} from './ferry.mjs';



// Mirror the C snapshot, including the current PC and the ten most recent instructions.
export async function createFerry(bytes,world=ferry){
  const {instance}=await WebAssembly.instantiate(bytes);
  const c=instance.exports;
  c._initialize();
  let maps,scripts,bits,keys;
  function configure(world){
    keys=fieldKeys(world);
    bits=stateIds(world);
    maps=Object.keys(world.maps);
    scripts=Object.keys(world.scripts);
    const data=encodeProject(world);
    const address=c.ferry_data(data.length);
    if(!address) throw Error('Incompatible field data');
    new Uint8Array(c.memory.buffer,address,data.length).set(data);
    c.ferry_configure();
    c.ferry_reset();
  }
  configure(world);
  const buffer=c.memory.buffer;
  const state=new Int32Array(buffer,c.ferry_state(),46+maxMaps+12+9+22);
  const oam=new Uint8Array(buffer,c.ferry_oam(),160);
  let video,revision;
  function send(key){
    if(key==='reset') c.ferry_reset();
    else c.ferry_input(keys.indexOf(key));
  }
  function check(s){
    c.ferry_state();
    const mask=ids=>ids.reduce((value,k)=>value|(1<<bits.indexOf(k)),0);
    const town=[s.phase,s.away,s.moved,...Array.from({length:6},(_,i)=>keys.indexOf(s.look[i])+1),
      s.gold,s.wounds,s.service,s.price,s.choice,s.receipt,bits.indexOf(s.equipped)+1,bits.indexOf(s.armor)+1,s.xp,s.rng,+!!s.battle?.selected,+!!s.battle?.spent,
      (s.battle?.partnerIndex??-1)+1,s.battle?.partnerHp??0,+!!s.battle?.target,+!!s.battle?.allyTarget,s.battle?.poison??0,s.battle?.allyPoison??0,s.battle?.recovered??0,s.allyXp,+!!s.battle?.allySelected,+!!s.battle?.allySpent];
    if(town.some((value,i)=>value!==state[46+maxMaps+12+i])) return false;
    const b=s.battle;
    if([b?.hp??0,b?.enemy??0,b?.turn??0,Number(!!b?.guard),Number(!!s.cleared),b?.index??0,
      b?.allyHp??0,+!!b?.allyGuard,+!!b?.selectAlly,s.medicine,b?.stock??0,b?.heal==null?0:b.heal?2:1]
      .some((v,i)=>v!==state[46+maxMaps+i])) return false;
    const expected=[maps.indexOf(s.map),s.x,s.y,keys.indexOf(s.facing),mask(s.items),
      mask(Object.keys(s.flags)),
      +s.paused,+!!s.dialogue,scripts.indexOf(s.event?.script),s.event?.pc??-1];
    if(maps.some((m,i)=>(s.visits[m]??0)!==state[46+i])) return false;
    if(expected.some((value,i)=>value!==state[i]) || s.trace.length!==state[15]) return false;
    return s.trace.every(({script,pc,next},i)=>scripts[state[16+3*i]]===script &&
      state[17+3*i]===pc && state[18+3*i]===(next??-1));
  }
  function frame(progress=16){
    const pixels=new Uint8Array(buffer,c.ferry_frame(progress),160*144);
    c.ferry_state();
    // New views invalidate the inspector's cached atlas when tile contents change.
    if(revision!==state[14]){
      revision=state[14];
      const vram=new Uint8Array(buffer,c.ferry_vram(),8192);
      video={vram,oam,bg:vram.subarray(0x1800,0x1c00),win:vram.subarray(0x1c00),tileCount:state[13]};
    }
    video.scx=state[10];
    video.scy=state[11];
    video.wy=state[12];
    return {pixels,video};
  }
  return {send,check,frame,configure};
}
