import {hex, openRom} from '../viewer/maps.mjs';
import {commands} from '../viewer/terrain.mjs';

const size = 0x4000;
export async function importProject(file) {
  const {rom, maps} = await openRom(file);
  const files = new Map();
  for (let i=0; i<16; i++) files.set('banks/'+hex(i)+'.bin', rom.slice(i*size,(i+1)*size));
  const placements = new Map();
  for (const map of maps) {
    const id = hex(map.address);
    const {rows, ...header} = map;
    files.set('maps/'+id+'.json', {...header, terrain:commands(rom,map.address)});
    // Preserve aliases when multiple headers lead to the same physical row.
    files.set('npc/'+id+'.json', rows.map(row => {
      if (!placements.has(row.pc)) placements.set(row.pc,row);
      return placements.get(row.pc);
    }));
  }
  function assemble() {
    const bytes = new Uint8Array(16*size);
    for (let i=0; i<16; i++) bytes.set(files.get('banks/'+hex(i)+'.bin'),i*size);
    for (const [pc,{x,y}] of placements) {
      for (const [index,value] of [x,y].entries()) {
        if (!Number.isInteger(value) || value<0 || value>63) throw RangeError('座標は 0〜63 の整数です。');
        const at=6*size+pc+2+index;
        bytes[at]=(bytes[at]&0xc0)|value;
      }
    }
    return bytes;
  }
  if (!assemble().every((v,i)=>v===rom[i])) throw Error('復元結果が原本と一致しません。');
  return {files, assemble, ids:maps.map(m=>hex(m.address))};
}
