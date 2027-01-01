import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

export function nativeTalk(t){
  const dir=mkdtempSync(join(tmpdir(),'talk-')),exe=join(dir,'talk');
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  execFileSync('cc',['-std=c99','-Wall','-Wextra','-Werror','engine/talk.c','tests/talk.c','-o',exe]);
  return (n,keys,speed=6,mask=0,raw=false)=>[...execFileSync(exe,raw?['raw']:[],{input:Buffer.from([n,speed,mask,...keys])})];
}
