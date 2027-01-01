// DMG field subset: signed or unsigned BG tiles, 8x8 OBJ, DMG palettes, WX=7.
// Build tiles directly in bitplane order, before assigning shared VRAM slots.
export function tiles(cols,rows){
  const data=new Uint8Array(cols*rows*16);
  function box(x,y,w,h,color){
    if(x<0 || y<0 || x+w>cols*8 || y+h>rows*8) throw RangeError('Box outside tile sheet');
    for(let j=y;j<y+h;j++) for(let i=x;i<x+w;i++){
      const p=16*((j>>3)*cols+(i>>3))+2*(j&7);
      const bit=128>>(i&7);
      data[p]=(data[p]&~bit)|(color&1?bit:0);
      data[p+1]=(data[p+1]&~bit)|(color&2?bit:0);
    }
  }
  return {cols,rows,data,box};
}

export function video(){
  const vram=new Uint8Array(8192);
  const bg=vram.subarray(0x1800,0x1c00);
  const win=vram.subarray(0x1c00);
  const oam=new Uint8Array(160);
  const ids=new Map();
  function upload(sheet){
    const out=new Uint8Array(sheet.cols*sheet.rows);
    for(let i=0;i<out.length;i++){
      const bytes=sheet.data.subarray(i*16,i*16+16);
      const key=String.fromCharCode(...bytes);
      if(!ids.has(key)){
        if(ids.size>=256) throw RangeError('Unsigned tile IDs exhausted');
        vram.set(bytes,ids.size*16);
        ids.set(key,ids.size);
      }
      out[i]=ids.get(key);
    }
    return out;
  }
  function mapTiles(map,sheet){
    if(sheet.cols>32 || sheet.rows>32) throw RangeError('Tile map exceeds 32x32');
    const cells=upload(sheet);
    for(let y=0;y<sheet.rows;y++)
      map.set(cells.subarray(y*sheet.cols,(y+1)*sheet.cols),32*y);
  }
  function object(slot,x,y,id,flags=0){
    if(slot<0 || slot>=40) throw RangeError('OAM slot outside 0..39');
    // Do not wrap objects beyond the left/top edge back into the display.
    if(x<=-8 || x>=160 || y<=-8 || y>=144) oam.fill(0,slot*4,slot*4+4);
    else oam.set([y+16,x+8,id,flags],4*slot);
  }
  return {vram,bg,win,oam,upload,mapTiles,object,scx:0,scy:0,wy:144,
    get tileCount(){return ids.size;}};
}

export function pixel(vram,id,x,y){
  const p=id*16+2*(y&7), shift=7-(x&7);
  return ((vram[p]>>shift)&1)|(((vram[p+1]>>shift)&1)<<1);
}

// Byte offsets in OAM order, before X priority and transparency.
export function scanline(oam,y){
  const line=[];
  for(let p=0;p<160 && line.length<10;p+=4){
    const row=y+16-oam[p];
    if(row>=0 && row<8) line.push(p);
  }
  return line;
}

// Defaults preserve the original demo palettes. Color 0 on an object is transparent.
export function raster(v,out=new Uint8ClampedArray(160*144*4)){
  const {vram,bg,win,oam,scx,scy,wy,signedTiles=false,bgp=0xe4,obp0=0xe0,obp1=0xe0}=v;
  const objects=new Uint8Array(160);
  let dst=0;
  for(let y=0;y<144;y++){
    objects.fill(0);
    const line=scanline(oam,y);
    // Draw the winning object last. X breaks ties before OAM order.
    line.sort((a,b)=>oam[b+1]-oam[a+1] || b-a);
    for(const p of line){
      const left=oam[p+1]-8, flags=oam[p+3], row=y+16-oam[p];
      for(let i=0;i<8;i++){
        const x=left+i;
        if(x<0 || x>=160) continue;
        const shade=pixel(vram,oam[p+2],flags&32?7-i:i,flags&64?7-row:row);
        if(shade) objects[x]=shade|(flags&0x90);
      }
    }
    const windowLine=y>=wy, map=windowLine?win:bg;
    const sy=windowLine?y-wy:(y+scy)&255;
    for(let x=0;x<160;x++){
      const sx=windowLine?x:(x+scx)&255;
      const id=map[(sy>>3)*32+(sx>>3)];
      const raw=pixel(vram,signedTiles && id<128?id+256:id,sx,sy);
      let shade=(bgp>>(2*raw))&3;
      const obj=objects[x];
      if(obj && (!(obj&128) || !raw)) shade=((obj&16?obp1:obp0)>>(2*(obj&3)))&3;
      const grey=255-85*shade;
      out[dst++]=grey; out[dst++]=grey; out[dst++]=grey; out[dst++]=255;
    }
  }
  return out;
}
