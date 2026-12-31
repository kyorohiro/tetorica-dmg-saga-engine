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
