import {textRun} from './text.mjs';
import {hex} from './maps.mjs';

// Fixed-width name slots can contain symbols outside the dialogue alphabet.
function nameAt(rom,pc) {
  let name='';
  for(let i=0;i<8;i++) {
    const glyph=textRun(rom,15,pc+i,1);
    name+=glyph.length?glyph.text:'[$'+hex(rom[0x38000+pc+i])+']';
  }
  return name.trimEnd();
}

// 0D:443A draws the low and high bytes separately through 00:016B.
export function initialHP({hp,id},low,high) {
  const limit=id===255?0:hp>>3;
  return hp-low%((limit&255)+1)-256*(high%((limit>>8)+1));
}

export function enemyRecord(rom,id) {
  const pc=0x6f80+10*id;
  const bytes=Array.from(rom.subarray(0x30000+pc,0x30000+pc+10));
  const abilityPC=bytes[8]+256*bytes[9];
  const abilities=Array.from(rom.subarray(0x30000+abilityPC,0x30000+abilityPC+1+(bytes[0]&15)));
  const namePC=0x6ec0+8*id;
  const enemy={id,pc,bytes,namePC,name:nameAt(rom,namePC),hp:bytes[2]+256*bytes[3],
    speed:bytes[5],defense:bytes[7],abilityPC,abilities,formations:[]};
  enemy.minHP=initialHP(enemy,(enemy.hp>>3)&255,enemy.hp>>11);
  return enemy;
}

export function abilityRecord(rom,id) {
  const pc=0x6f80+8*id, namePC=0x6640+8*id;
  const bytes=Array.from(rom.subarray(0x2c000+pc,0x2c000+pc+8));
  return {id,pc,bytes,namePC,name:nameAt(rom,namePC),script02Candidate:Boolean(bytes[0]&1),enemies:[]};
}

// Script 02, normal status, one enemy group with one member.
// Party slots 0..members-1 are available. No other actors consume C0A6.
export function enemyAction(rom,enemy,seed) {
  // 0C:499F with D848 and CFC0 both zero. Other turns are outside this probe.
  if(enemy.id===0xfe) return {first:0,slot:0,ability:0xf7,target:8,seed};
  const members=4;
  const draw=()=>rom[0x3c000+(seed=(seed+1)&255)];
  const roll=draw()%255;
  const base=0x32f00+8*(rom[0x33d50+enemy.id]>>4);
  const size=enemy.abilities.length;
  let first=0;
  while(first<size-1 && roll>=rom[base+first]) first++;
  for(let i=0;i<size;i++) {
    const slot=(first+i)%size;
    const ability=enemy.abilities[slot];
    const flags=rom[0x32f80+8*ability];
    if(!(flags&1)) continue;
    let target;
    if(flags&16) target=flags&32?9:8;
    else if(!(flags&32)) {
      draw();
      target=5;
    } else {
      if(flags&128) {
        for(let n=0;n<members;n++) {
          if(draw()%101<=50) {target=n;break;}
        }
      }
      if(target===undefined) {
        target=draw()%5;
        if(target>=members) target=0;
      }
    }
    return {first,slot,ability,target,seed};
  }
}
