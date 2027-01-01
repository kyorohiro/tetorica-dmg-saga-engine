import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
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
