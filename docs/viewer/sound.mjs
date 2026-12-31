// Japanese Rev 0 only. Store CPU addresses, never a copy of a stream.
import {musicChoices} from './dialogue.mjs';

export function indexSound(files,rom){
  const menu=musicChoices(rom);
  const word=pc=>rom[0x34000+pc]|rom[0x34000+pc+1]<<8;
  const bgm=Array.from({length:19},(_,i)=>{
    const pc=0x49f5+6*i;
    return {id:i+1,pc,menuRow:menu.findIndex(m=>m.value===i+1),
      ch1:word(pc+2),ch2:word(pc),ch3:word(pc+4)};
  });
  const sfx=Array.from({length:(0x7b37-0x7ac5)/2},(_,i)=>({
    id:i+1,ch1:word(0x7ac5+2*i),ch4:word(0x7b37+2*i)
  }));
  files.set('sound/music-menu.json',menu);
  files.set('sound/bgm.json',bgm);
  files.set('sound/sfx.json',sfx);
}
