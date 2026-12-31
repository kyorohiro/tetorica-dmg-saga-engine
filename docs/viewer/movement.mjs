const neighbors=[[0,1],[0,-1],[-1,0],[1,0]];
const terrainMask = attr => attr & 0x84 ? null : ((attr&3) ? (attr&3)^3 : 0);

// Japanese Rev 0, 00:1BB9 and 00:32D8. Only the initial, stationary state.
export function movementOptions(rom, set, cells, rows, row, player) {
  const attribute = (x,y) => rom[0x1f000 + set*32 + (cells[y*64+x]&31)];
  const origin = attribute(row.x,row.y);
  // When initialization skips +0B, its previous value is not known.
  const mask = terrainMask(origin);
  return neighbors.map(([dx,dy])=>{
    const x=row.x+dx, y=row.y+dy;
    const result={x,y,origin,mask};
    if (x<0 || x>=64 || y<0 || y>=64) return {...result,status:'outside'};
    const target=attribute(x,y);
    const occupant=rows.find(r=>r.slot && r.x===x && r.y===y);
    // 00:3290 onwards, evaluated for the terrain even on fixed candidates.
    let status='open';
    if (occupant) status='occupied';
    else if (player && player.x===x && player.y===y) status='player';
    else if (target&128) status='wall';
    else if (mask!==null && (mask&target)) status='mask';
    else if ((target&7)===3) status='both';
    else if (mask===null && target!==0) status='unknown';
    return {...result,target,status,occupant:occupant?.number};
  });
}

// 00:353A transfers bit 7 before the coordinate is committed (00:3507).
// Simulate one accepted move only. A manual pose preview cannot move a blocker.
export function occupancy(row, move, step) {
  const moving = Boolean(row.slot && !row.fixed && move.status==='open' && step>0);
  return {
    source: Boolean(row.slot && !moving),
    destination: moving ? 'moving' : move.status==='player' ? 'player' :
      move.status==='occupied' ? 'neighbor' : null
  };
}

// A from an adjacent tile, stationary slots, C43D and FF8B clear.
// The side of P relative to the NPC already equals the reverse of P's facing.
export function interaction(rom, row, move, side, state1F = 0) {
  const unchanged = kind => ({kind,direction:row.direction});
  if (state1F) return unchanged('alternate');
  if (!row.slot || !move || move.target == null || move.occupant) return unchanged('unavailable');
  const player = move.target >= 0xc0 ? 0 : terrainMask(move.target);
  if (move.mask !== 0 && player !== 0) {
    if (move.mask == null || player == null) return unchanged('unknown');
    if (!(move.mask & player)) return unchanged('blocked');
  }
  if (row.type===9 || row.type===10) return {kind:'up',direction:1};
  if (row.type===4) return unchanged('special');
  if (row.type>3) return unchanged('unknown');
  const direction = row.pose===3 ? row.direction : side;
  return {...scriptEntry(rom,row.type,row.event),direction};
}

export function scriptEntry(rom,type,event) {
  if (type>3 || (!type && event===0x70)) return {kind:'exception'};
  const bank = type ? 10 : 11;
  const index = Math.max(0,type-1)*256 + event;
  // Rev 0 packs each pointer table immediately before its first script.
  // The 0A table spans types 01 and 02. Later bytes can look like pointers.
  const base=bank*0x4000;
  const first=rom[base]+256*rom[base+1];
  if (!Number.isInteger(event) || event<0 || event>255 || !Number.isInteger(type) || type<0 ||
      !(first>=0x4002 && first<0x8000) || first%2 || 0x4000+index*2>=first)
    return {kind:'invalid'};
  const offset = base + index*2;
  const pc = rom[offset] + 256*rom[offset+1];
  if (!(pc>=first && pc<0x8000) || offset+1>=rom.length || base+pc-0x4000>=rom.length) return {kind:'invalid'};
  return {kind:'script',bank,table:0x4000+index*2,pc};
}

// 00:3162 → F0:05 → 00:3B6F. Assume the pending event slot is free.
// The four C2A9 records correspond to F0:08–0B. Don't invent their map positions.
export function dismountOptions(rom,set,cells,rows,x,y) {
  const attr=(x,y)=>rom[0x1f000+32*set+(cells[64*y+x]&31)];
  const mask=terrainMask(attr(x,y));
  return neighbors.map(([dx,dy],direction)=>{
    const tx=x+dx, ty=y+dy;
    const move={x:tx,y:ty,direction};
    if (tx<0 || tx>=64 || ty<0 || ty>=64) return {...move,status:'outside'};
    if (rows.some(r=>r.slot && r.x===tx && r.y===ty)) return {...move,status:'occupied'};
    const target=attr(tx,ty);
    move.attribute=target;
    // 3BA0–3BBC: high-bit terrain bypasses the C434 test.
    if (target>=0xe0) return {...move,status:'event'};
    if (target<0x80) {
      if ((target&3)===3) return {...move,status:'both'};
      if (mask==null && target!==0) return {...move,status:'unknown'};
      if (mask&target) return {...move,status:'mask'};
    }
    return {...move,status:'allowed'};
  });
}
