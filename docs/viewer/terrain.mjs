// Addresses in comments refer to the Japanese Rev 0 fixed bank.
export function commands(rom, address) {
  const header = 6*0x4000 + address;
  const offset = rom[header] | rom[header+1]<<8;
  let p = 8*0x4000 + offset;
  const end = p - (offset % 0x4000) + 0x4000;
  const byte = () => {
    if (p >= end || p >= rom.length) throw RangeError('Map command exceeds bank');
    return rom[p++];
  };
  const ops = [];
  while (true) {
    const pc = p;
    const a = byte(), b = byte(), op = a >> 4;
    if (!op) return {offset, set:rom[header+2], ops, end:{op, pc, size:2}};
    if (op > 10) throw Error('Unknown map command');
    const item = {pc, op, x:b&63, y:((a&15)<<2)|(b>>6)};
    if (op === 10) Object.assign(item,{id:a&15,min:b>>4,max:b&15});
    if (op === 1 || [3,4,5,6,9].includes(op)) {
      const tile = byte();
      item.first = tile & 63;
      item.second = op !== 1 && tile >= 64 ? byte() : item.first;
    }
    item.size = p-pc;
    ops.push(item);
  }

}

function stops(item, values) {
  return item.op === 10 && (values[item.id] < item.min || values[item.id] > item.max);
}

// Include the terminating instruction, even when it is an early condition.
export function executionLength(terrain, values) {
  const i = terrain.ops.findIndex(item => stops(item, values));
  return (i < 0 ? terrain.ops.length : i) + 1;
}

export function arcPoints(rom,radius) {
  const pos=0x2670+2*(radius-1), points=[];
  let p=rom[pos] | rom[pos+1]<<8;
  while (rom[p]!==255) {
    if (p+1>=0x4000 || p+1>=rom.length) throw RangeError('Invalid arc');
    points.push([rom[p++],rom[p++]]);
  }
  return points;
}

export function drawTiles({ops,arcs}, values, rom, limit = ops.length) {
  const cells = new Uint8Array(4096);
  let x0=0, y0=0, lastX=0, lastY=0;
  for (let i=0; i<ops.length && i<limit; i++) {
    const {op,x,y,first,second} = ops[i];
    if (op === 10) {
      if (stops(ops[i], values)) break;
      continue;
    }
    if (op === 2) { x0=x; y0=y; continue; }
    if (op === 1) { cells[y*64+x]=first; continue; }
    if (op === 7) {
      for (let i=0;i<4096;i++) cells[i]=((i ^ (i>>6))&1) ? y : x;
      continue;
    }
    if (op === 8) {
      // 2293 scans a vertical spine, extending matching rows in each direction.
      const target = cells[y0*64+x0];
      for (const step of [1,-1]) {
        for (let j=y0+(step<0 ? -1 : 0);j>=0 && j<64 && cells[j*64+x0]===target;j+=step) {
          for (let i=x0;i<64 && cells[j*64+i]===target;i++) cells[j*64+i]=x;
          for (let i=x0-1;i>=0 && cells[j*64+i]===target;i--) cells[j*64+i]=x;
        }
      }
      continue;
    }
    const plot = (i,j,k=0) => {
      if (i>=0 && i<64 && j>=0 && j<64) cells[j*64+i] = k&1 ? second : first;
    };
    if (op === 3 || op === 4) {
      const l=Math.min(x,x0), r=Math.max(x,x0), t=Math.min(y,y0), b=Math.max(y,y0);
      if (op === 4) {
        for (let j=t;j<=b;j++) for (let i=l;i<=r;i++) plot(i,j,i-l+j-t);
      } else {
        // Each corner is visited twice without advancing the alternating tile.
        let k=0;
        for (let i=l;i<=r;i++) plot(i,t,k++);
        k--;
        for (let j=t;j<=b;j++) plot(r,j,k++);
        k--;
        for (let i=r;i>=l;i--) plot(i,b,k++);
        k--;
        for (let j=b;j>=t;j--) plot(l,j,k++);
      }
    }
    if (op === 5) {
      const radius=Math.abs(x-x0)+Math.abs(y-y0);
      if (radius>0 && radius<8) {
        // Short arcs use the local cartridge's point lists (2670).
        for (const [a,b] of arcs?.[radius] ?? arcPoints(rom,radius)) {
          plot(x0+a,y0+b); plot(x0+b,y0-a); plot(x0-a,y0-b); plot(x0-b,y0+a);
        }
      } else {
        let a=(x-x0)*256, b=(y-y0)*256;
        for (let n=0;n<=radius*8;n++) {
          if (radius) { a+=Math.trunc(b/radius); b-=Math.trunc(a/radius); }
          plot(x0+(a>>8),y0+(b>>8));
        }
      }
    }
    if (op === 6 || op === 9) {
      const sx=op===6?x0:lastX, sy=op===6?y0:lastY;
      const dx=Math.abs(x-sx), dy=Math.abs(y-sy), major=Math.max(dx,dy);
      let error=Math.max(1,major>>1), i=sx, j=sy;
      for (let k=0;k<=major;k++) {
        plot(i,j,k);
        // 25AB compares major with the accumulated error. Equality stays axial.
        error+=Math.min(dx,dy);
        if (dx>=dy || error>major) i+=Math.sign(x-sx);
        if (dy>dx || error>major) j+=Math.sign(y-sy);
        if (error>major) error-=major;
      }
      lastX=x; lastY=y;
    }
  }
  return cells;
}

export function render(canvas, rom, terrain, cells, layer, mono=false) {
  const ctx=canvas.getContext('2d');
  const image=ctx.createImageData(1024,1024);
  // Field fade-in at 3EA2 ends with BGP $D2 (color IDs 0..3 → shades 2,0,1,3).
  const shades=mono ? [0xffffff,0xaaaaaa,0x555555,0] : [0xd6e5bc,0x91af87,0x486657,0x182a2a];
  const palette=shades.map((_,i)=>shades[(0xd2>>(2*i))&3]);
  const base=7*0x4000+0x3800+terrain.set*32;
  for (let n=0;n<cells.length;n++) {
    const code=cells[n];
    const index=(code&32)===layer ? code&31 : layer ? 1 : 2;
    const tile=0x8000+64*rom[base+index];
    for (let y=0;y<16;y++) for (let x=0;x<16;x++) {
      // 2155 writes two consecutive tiles, then sets bit 5 for the next row.
      const p=tile+(x>>3)*16+(y>>3)*32+(y&7)*2;
      const bit=7-(x&7);
      const rgb=palette[((rom[p]>>bit)&1)+2*((rom[p+1]>>bit)&1)];
      const dst=4*(((n>>6)*16+y)*1024+(n&63)*16+x);
      image.data[dst]=rgb>>16;
      image.data[dst+1]=(rgb>>8)&255;
      image.data[dst+2]=rgb&255;
      image.data[dst+3]=255;
    }
  }
  ctx.putImageData(image,0,0);
}
