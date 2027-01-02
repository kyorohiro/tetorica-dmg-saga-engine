import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,openSync,closeSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

function build(t){
  const dir=mkdtempSync(join(tmpdir(),'talk-')),exe=join(dir,'talk');
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  execFileSync('cc',['-std=c99','-Wall','-Wextra','-Werror','engine/talk.c','tests/talk.c','-o',exe]);
  return exe;
}

export function nativeSpeakers(t,frames){
  const input=Buffer.concat(frames);
  return [...execFileSync(build(t),['slots'],{input})].map(v=>v-1);
}

export function nativeTalk(t){
  const exe=build(t);
  return (n,keys,speed=6,mask=0,raw=false)=>[...execFileSync(exe,raw?['raw']:[],{input:Buffer.from([n,speed,mask,...keys])})];
}

export function nativeWalk(t){
  const exe=build(t);
  return ({x,y,dx,dy},n,keys)=>execFileSync(exe,['walk'],{input:Buffer.from([x,y,dx,dy,n,...keys])});
}

export function nativeDraws(t,table,frames){
  const input=Buffer.concat([table.subarray(0,256),...frames]);
  return execFileSync(build(t),['draw'],{input});
}

export function nativeMoves(t,frames){
  return execFileSync(build(t),['move'],{input:Buffer.concat(frames),maxBuffer:16*1024*1024});
}

export function nativeFrames(t){
  const exe=build(t);
  return (seed,table,count,dialog)=>{
    const size=2+16+256+4096;
    const input=Buffer.concat([Buffer.from([count,count>>8]),table.subarray(0,256),seed,
      dialog?Buffer.from([dialog.slot,dialog.length,...dialog.keys]):Buffer.alloc(0)]);
    const output=execFileSync(exe,[dialog?'ft':'frames'],{input,maxBuffer:size*count+1024});
    if(output.length!==size*count)throw Error('Incomplete NPC trace');
    return i=>output.subarray(i*size,(i+1)*size);
  };
}

export function nativeOpening(t,{cells,terrain,attributes,actors},div){
  const rows=actors.flatMap(a=>[a.slot,a.x,a.y,+a.fixed,a.direction,a.pose,a.imageSlot,a.event,a.type,a.condition.bit??0]);
  const input=Buffer.concat([Buffer.from([div,actors.length,...rows]),cells,terrain,Buffer.from(attributes)]);
  return execFileSync(build(t),['init'],{input});
}

export function nativeSprites(t,frames){
  return execFileSync(build(t),['oam'],{input:Buffer.concat(frames)});
}

export function nativeScroll(t,frames){
  return execFileSync(build(t),['pixels'],{input:Buffer.concat(frames)});
}

export function nativeRender(t,bank,frames){
  return execFileSync(build(t),['render'],{input:Buffer.concat([bank.subarray(0,1024),...frames])});
}

export function nativePages(t,bank,frames){
  // Large page batches can stall while the child writes results and the parent
  // is still feeding stdin. Keep only stdout on a pipe in the synchronous call.
  const exe=build(t),input=exe+'.input';
  writeFileSync(input,Buffer.concat([bank.subarray(0,1024),...frames]));
  const fd=openSync(input,'r');
  try{
    return execFileSync(exe,['buffers'],{stdio:[fd,'pipe','pipe'],timeout:15000});
  }finally{
    closeSync(fd);
  }
}

export function nativeLeaderTiles(t,files,parties){
  const images=files.get('banks/0D.bin').subarray(0x2b70,0x2c70);
  return execFileSync(build(t),['L'],{input:Buffer.concat([images,files.get('banks/03.bin'),...parties])});
}

export function nativeNpcTiles(t,files,frames){
  const input=Buffer.concat([files.get('banks/03.bin'),files.get('banks/04.bin'),...frames]);
  return execFileSync(build(t),['N'],{input,timeout:15000});
}

export function nativeMenuTerrain(t,requests){
  return execFileSync(build(t),['terrain-menu'],{input:Buffer.concat(requests)});
}

export function nativeTerrainTiles(t,files,requests){
  const input=Buffer.concat([files.get('banks/07.bin').subarray(0x3800),files.get('banks/02.bin'),...requests]);
  return execFileSync(build(t),['G'],{input});
}

export function nativeBackground(t,terrain,requests){
  const input=[terrain];
  for(const {x,y,offset=0,layer=0,strip='view',before} of requests)
    input.push(Buffer.of(x,y,offset&255,offset>>8,layer,['view','row','column'].indexOf(strip)),before);
  return execFileSync(build(t),['B'],{input:Buffer.concat(input)});
}

export function nativeCamera(t){
  const exe=build(t);
  return ({player,terrain},steps)=>execFileSync(exe,['C'],{
    input:Buffer.concat([Buffer.of(player.x,player.y),terrain,Buffer.from(steps)])
  });
}

export function nativeTransfers(t,files,requests){
  const input=Buffer.concat([files.get('banks/07.bin').subarray(0,2048),...requests]);
  return execFileSync(build(t),['X'],{input});
}

export function nativeNorthExit(t,counters){
  return execFileSync(build(t),['Z'],{input:Buffer.from(counters)});
}
