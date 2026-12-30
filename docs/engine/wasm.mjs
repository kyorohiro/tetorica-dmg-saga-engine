import {ferry} from './ferry.mjs';

const keys=['up','down','left','right','action','pause','step'];
import {encodeProject} from './project.mjs';

// Mirror the C snapshot, including the current PC and the ten most recent instructions.
export async function createFerry(bytes,world=ferry){
  const {instance}=await WebAssembly.instantiate(bytes);
  const c=instance.exports;
  c._initialize();
  let maps,scripts;
  function configure(world){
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
  const state=new Int32Array(buffer,c.ferry_state(),48);
  const oam=new Uint8Array(buffer,c.ferry_oam(),160);
  let video,revision;
  function send(key){
    if(key==='reset') c.ferry_reset();
    else c.ferry_input(keys.indexOf(key));
  }
  function check(s){
    c.ferry_state();
    const expected=[maps.indexOf(s.map),s.x,s.y,keys.indexOf(s.facing),+s.items.includes('pass'),
      (s.flags.light?2:0)|(s.flags.report?4:0),...maps.map(m=>s.visits[m]??0),
      +s.paused,+!!s.dialogue,scripts.indexOf(s.event?.script),s.event?.pc??-1];
    if(expected.some((value,i)=>value!==state[i]) || s.trace.length!==state[17]) return false;
    return s.trace.every(({script,pc,next},i)=>scripts[state[18+3*i]]===script &&
      state[19+3*i]===pc && state[20+3*i]===(next??-1));
  }
  function frame(progress=16){
    const pixels=new Uint8Array(buffer,c.ferry_frame(progress),160*144);
    c.ferry_state();
    // New views invalidate the inspector's cached atlas when tile contents change.
    if(revision!==state[16]){
      revision=state[16];
      const vram=new Uint8Array(buffer,c.ferry_vram(),8192);
      video={vram,oam,bg:vram.subarray(0x1800,0x1c00),win:vram.subarray(0x1c00),tileCount:state[15]};
    }
    video.scx=state[12];
    video.scy=state[13];
    video.wy=state[14];
    return {pixels,video};
  }
  return {send,check,frame,configure};
}
