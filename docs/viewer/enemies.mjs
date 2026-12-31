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
