// Japanese Rev 0, 00:1BB9 and 00:32D8. Only the initial, stationary state.
export function movementOptions(rom, set, cells, rows, row, player) {
  const attribute = (x,y) => rom[0x1f000 + set*32 + (cells[y*64+x]&31)];
  const origin = attribute(row.x,row.y);
  // When initialization skips +0B, its previous value is not known.
  const mask = origin & 0x84 ? null : ((origin&3) ? (origin&3)^3 : 0);
  return [[0,1],[0,-1],[-1,0],[1,0]].map(([dx,dy])=>{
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
