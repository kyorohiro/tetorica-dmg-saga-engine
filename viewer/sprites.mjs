// Bank 01 stores two interleaved OAM layouts per pose and direction.
export function spriteParts(rom, row, frame = 0) {
  if (row.image == null) return [];
  const parts = [];
  for (let q = 0; q < 4; q++) {
    const p = 0x4000 + row.pose*128 + row.direction*32 + q*8 + frame;
    const dx = (q%2)*8 + rom[p+2];
    const dy = (q>>1)*8 + rom[p];
    const tile = rom[p+4], flags = rom[p+6];
    parts.push({dx, dy, tile, flags, offset:0xc000 + row.image*256 + tile*16});
  }
  return parts;
}

export function drawSprite(ctx, rom, parts, x, y) {
  const palette = [null, '#ecf7be', '#799557', '#152516'];
  for (const part of parts) {
    for (let v = 0; v < 8; v++) {
      const i = part.offset + 2*((part.flags & 64) ? 7-v : v);
      for (let u = 0; u < 8; u++) {
        const bit = (part.flags & 32) ? u : 7-u;
        const color = ((rom[i] >> bit)&1) + 2*((rom[i+1] >> bit)&1);
        if (!color) continue;
        ctx.fillStyle = palette[color];
        ctx.fillRect(x+part.dx+u, y+part.dy+v, 1, 1);
      }
    }
  }
}

// One accepted move, sampled after each position update. The DMA counter
// advances on RST $10, independently of the NPC position routine.
export function walkState(row, direction, step, counter) {
  const [vx,vy] = [[0,1],[0,-1],[-1,0],[1,0]][direction];
  const arrived = step === 17;
  return {
    x: (row.x + (arrived ? vx : 0)) & 63,
    y: (row.y + (arrived ? vy : 0)) & 63,
    dx: arrived ? 0 : vx*step,
    dy: arrived ? 0 : vy*step,
    frame: (counter >> 4) & 1
  };
}
