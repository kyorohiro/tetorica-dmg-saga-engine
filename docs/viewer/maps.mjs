export const baseline = '56b3659210b1dde9e2494281bca2c7fc6141cb1828fe4a1d26a30c8740b3a696';
export const hex = n => n.toString(16).toUpperCase().padStart(2, '0');

export async function openRom(file) {
  if (file.size !== 262144) throw Error('256 KiB の .gb ファイルを指定してください。');
  const data = await file.arrayBuffer();
  if (!globalThis.crypto?.subtle) throw Error('localhost または HTTPS で開いてください。');
  const digest = await crypto.subtle.digest('SHA-256', data);
  if (Array.from(new Uint8Array(digest), hex).join('').toLowerCase() !== baseline)
    throw Error('調査対象の Sa・Ga2 日本版 Rev 0 と一致しません。');
  return {rom:new Uint8Array(data), maps:inventory(new Uint8Array(data, 7 * 0x4000, 0x4000),{include0E:true})};
}

function mapAt(bank, address) {
  if (bank.length !== 0x4000) throw Error('Expected bank 07');
  const read = p => {
    if (p < 0x4000 || p >= 0x8000) throw RangeError('Outside bank 07');
    return bank[p - 0x4000];
  };
  const flags = read(address + 3);
  const rows = [];
  let p = address + (flags & 64 ? 6 : 4);
  const count=read(p++);
  const entries=Array.from({length:count},(_,index)=>{
    const pc=p+2*index, arg=read(pc), type=read(pc+1);
    const entry={pc,type,arg,index};
    if (type===6 && arg===255) entry.saved=true;
    else if (type===5 || type===6) {
      entry.destination=(type===5 ? 0x4000 : 0x4400)+4*arg;
      entry.target=read(entry.destination)+256*read(entry.destination+1);
    }
    return entry;
  });
  const images = [];
  let imageAddress=null;
  if (flags & 128) {
    p += count*2;
    imageAddress=p;
    while (images.length < 6) {
      const image = read(p++);
      if (image === 255) break;
      images.push(image);
    }
    for (; read(p) !== 255; p += 6) {
      const selector = read(p), arg = read(p+1);
      const condition = selector === 128 ? {bit: arg}
        : {id: selector & 31, min: arg >> 4, max: arg & 15};
      const imageSlot = (read(p+5)>>4)&7;
      const image = imageSlot === 7 ? 0x3f : images[imageSlot-1];
      rows.push({fixed:Boolean(read(p+5)&128), imageSlot, image, direction:read(p+2)>>6, pose:read(p+3)>>6,
        number: rows.length+1, pc:p, condition,
        x:read(p+2)&63, y:read(p+3)&63, type:read(p+5)&15, event:read(p+4)});
    }
  }
  return {address, rows, entries, images, imageAddress, terrainAnimation:(flags>>4)&3, tileCount:flags&15, refs:[], enabled:Boolean(flags & 128)};
}

// Script transfers and the sixteen destinations of the travel menu.
function observed0E(i) { return (i>=0 && i<=9) || (i>=0x10 && i<=0x1f); }

export function inventory(bank,{include0E=false}={}) {
  const maps = new Map();
  function add(offset,ref) {
    const address = bank[offset] + bank[offset+1]*256;
    if (!maps.has(address)) maps.set(address,mapAt(bank,address));
    maps.get(address).refs.push(ref);
  }
  for (let i = 0; i < 511; i++) add(i*4,(i < 256 ? '05' : '06') + ':' + hex(i & 255));
  // Keep the original survey population by default.
  if (include0E) for (let i=0;i<=0x1f;i++) if (observed0E(i)) add(0x2f80+i*4,'0E:'+hex(i));
  return [...maps.values()].sort((a,b) => a.address-b.address);
}

export function evaluate(rows, values, bits) {
  let used = 0;
  return rows.map(row => {
    const c = row.condition;
    const pass = 'bit' in c ? !bits[c.bit] : values[c.id] >= c.min && values[c.id] <= c.max;
    if (used === 16) return {...row, reason:'枠上限'};
    if (!pass) return {...row, reason:'条件外'};
    return {...row, slot:++used};
  });
}

// 1C2B–1C60, 1C9D. Assume a stationary player and an ordinary transfer.
export function savePosition(player, targetY) {
  const {address,x,y,direction}=player;
  return [address&255,address>>8,x|((direction^1)<<6),(y+1)|(targetY&128)];
}

// Index from the placement flag base. Dialogue flags start 23 bytes later.
export const dialogueBitOffset=(0xc31d-0xc306)*8;
export const flagCount=dialogueBitOffset+256;
export function applyStep(step,state,flags){
  if (step.after!=null) state[step.id]=step.after;
  if (step.bit!=null) flags[dialogueBitOffset+step.bit]=step.bitValue;
}

// Replay only changes preceding each transfer. Later dialogue may change the same flags.
export function transfers(rom, steps, values, bits, {player,saved}={}) {
  const state=values.slice(), flags=bits.slice(), result=[];
  const bank=rom.subarray(7*0x4000,8*0x4000);
  let temporaryReturn; // undefined before first transfer, null if origin unknown
  for (const step of steps) {
    applyStep(step,state,flags);
    for (const event of step.events??[]) {
      if (event.type>=0xf1 && event.type<=0xf6) player=undefined;
      let record;
      if (event.saved) {
        record=saved;
      } else if (event.destination!=null) {
        const p=event.destination-0x4000;
        if (p>=0 && p+4<=bank.length && (event.type!==14 || observed0E(event.arg)))
          record=bank.subarray(p,p+4);
        if (event.temporary) {
          // 9E/9F leave C316 intact. Only the first 0D saves C45C.
          if (temporaryReturn===undefined) temporaryReturn=player??null;
        } else saved=record && player ? savePosition(player,record[3]) : undefined;
      } else continue;
      if (!record) {
        player=undefined;
        result.push({event});
        continue;
      }
      const [lo,hi,x,y]=record, address=lo+256*hi;
      const map=mapAt(bank,address);
      player={address,x:x&63,y:y&63,direction:x>>6};
      result.push({event,...player,saved,...(event.temporary ? {temporaryReturn} : {}),values:state.slice(),bits:flags.slice(),
        occupants:evaluate(map.rows,state,flags).filter(r=>r.slot)});
    }
  }
  return result;
}

// 2647 scans D000–DFFF. Only the first 32 indices are unambiguous at 298A.
export function exits(map,cells) {
  const links=[];
  for (let i=0;i<cells.length;i++) {
    const tile=cells[i]&31;
    if (tile<3 || tile>=3+map.tileCount) continue;
    const index=links.length;
    const entry=index<32 ? map.entries[index] : undefined;
    links.push({index,x:i&63,y:i>>6,layer:cells[i]&32,entry});
  }
  return links;
}

// 00:27D2 handles numbered cells first. For an ordinary cell, 284A → 2987
// accepts C0–DF and 298A uses the attribute's low five bits as the table index.
export function attributeExits(map,cells,rom,set) {
  const links=[];
  for (let i=0;i<cells.length;i++) {
    const tile=cells[i]&31;
    if (tile>=3 && tile<3+map.tileCount) continue;
    const attribute=rom[0x1f000+set*32+tile];
    if ((attribute&0xe0)!==0xc0) continue;
    const index=attribute&31;
    links.push({index,x:i&63,y:i>>6,layer:cells[i]&32,attribute,entry:map.entries[index]});
  }
  return links;
}

// Compare two positions: standing on this cell vs facing it (00:3057–3073).
// The alternate A path (state 1F != 0) checks the player's own cell instead.
export function inspectCell(map,cells,rom,set,rows,x,y) {
  const tile=cells[y*64+x]&31;
  const attribute=rom[0x1f000+set*32+tile];
  const numbered=tile>=3 && tile<3+map.tileCount;
  const occupant=rows.find(r=>r.slot && r.x===x && r.y===y);
  const match=l=>l.x===x && l.y===y;
  const foot=numbered ? exits(map,cells).find(match)
    : (attribute&0xe0)===0xc0 ? {index:attribute&31,entry:map.entries[attribute&31]} : null;
  // 314D rejects numbered cells. 315B requires E0–FF before 298A.
  const front=occupant ? {kind:'npc',number:occupant.number}
    : numbered ? {kind:'numbered'}
    : attribute>=0xe0 ? {kind:'event',index:attribute&31,entry:map.entries[attribute&31]}
    : {kind:'none'};
  // 00:284E schedules F0 only if the pending event slot is free.
  const forced=!numbered && (attribute&0xc0)===0x80
    ? {direction:attribute&3,speed:1<<((attribute>>2)&3)} : null;
  return {tile,attribute,numbered,foot,forced,front,alternate:!numbered && attribute<0xc0};
}
