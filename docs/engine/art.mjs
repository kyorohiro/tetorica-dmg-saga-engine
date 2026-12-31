import {tiles,pixel} from './video.mjs';

const ink=3, dark=2, light=1, paper=0;

export const terrainKeys=[...'.:fT~=<>#BS^v'];

export function terrainPixels(t){
  const sheet=tiles(2,2);
  ground(sheet.box,0,0,t,0,false);
  return Array.from({length:256},(_,i)=>pixel(sheet.data,(i>>7)*2+((i>>3)&1),i,i>>4)).join('');
}

export const buildingHeights={house:32,unlit:48,lit:48};
export function buildingPixels(key){
  const height=buildingHeights[key],sheet=tiles(4,height/8);
  // The standard beam extends three pixels outside the editable footprint.
  const clipped=(x,y,w,h,c)=>sheet.box(Math.max(0,x),y,Math.min(x+w,32)-Math.max(0,x),h,c);
  for(let y=0;y<height;y+=16) for(let x=0;x<32;x+=16) ground(sheet.box,x,y,'.',0,false);
  building(clipped,0,0,key==='house'?'H':'L',key==='lit');
  return Array.from({length:32*height},(_,i)=>pixel(sheet.data,(i>>8)*4+((i>>3)&3),i,i>>5)).join('');
}

// One record per terrain key: ASCII terrain type (zero for procedural art), then four 2bpp tiles.
export function terrainBytes(world){
  // Followed by house, unlit and lit tower, each with a presence byte.
  let offset=terrainKeys.length*65;
  const sizes=Object.entries(buildingHeights);
  const bytes=new Uint8Array(offset+sizes.reduce((sum,[,h])=>sum+1+h*8,0));
  terrainKeys.forEach((t,i)=>{
    const pixels=world.terrain?.[t];
    if(!pixels) return;
    const sheet=tiles(2,2);
    drawTerrain(sheet.box,0,0,pixels);
    bytes[i*65]=t.charCodeAt(0);
    bytes.set(sheet.data,i*65+1);
  });
  for(const [key,h] of sizes){
    const pixels=world.buildings?.[key];
    if(pixels){
      const sheet=tiles(4,h/8);
      drawTerrain(sheet.box,0,0,pixels,32);
      bytes[offset]=1;
      bytes.set(sheet.data,offset+1);
    }
    offset+=1+h*8;
  }
  return bytes;
}

export function drawTerrain(box,x,y,pixels,width=16){
  for(let i=0;i<pixels.length;i++) box(x+i%width,y+Math.floor(i/width),1,1,Number(pixels[i]));
}

export function ground(box,x,y,t,seed,shore){
  if(t==='^'||t==='v'){
    const up=t==='^';
    box(x,y,16,16,ink);
    for(let i=0;i<4;i++){
      const inset=up?4-i:1+i;
      box(x+inset,y+2+i*3,16-2*inset,2,up?light:dark);
      box(x+inset,y+2+i*3,16-2*inset,1,paper);
    }
    return;
  }
  if(t==='#'){
    box(x,y,16,16,ink);
    for(let j=0;j<16;j+=8){
      box(x,y+j,16,7,dark);
      box(x,y+j,16,1,light);
      box(x+(j?11:3),y+j,1,7,ink);
    }
    return;
  }
  if(t==='B'){
    box(x,y,16,16,paper);
    box(x+1,y,14,16,ink);
    box(x+2,y+2,12,11,light);
    box(x+4,y+2,8,3,paper);
    box(x+2,y+6,12,6,dark);
    box(x+2,y+7,12,1,paper);
    box(x+3,y+14,10,2,paper);
    return;
  }
  if(t==='S'){
    box(x,y,16,16,paper);
    box(x+1,y+4,14,3,dark);
    box(x+1,y+13,14,3,ink);
    for(const a of [4,11]){
      box(x+a,y,1,11,ink);
      box(x+a-1,y+1,3,9,ink);
      box(x+a,y+2,1,8,light);
      box(x+a-3,y+10,7,1,ink);
      box(x+a,y+11,1,3,dark);
    }
    return;
  }
  box(x,y,16,16,light);
  box(x+seed,y+3,2,2,dark);
  box(x+seed+3,y+1,1,3,dark);
  box(x+12-seed,y+12,2,1,paper);
  if (t==='~') {
    box(x,y,16,16,dark);
    box(x+seed,y+5,5,1,light);
    box(x+11-seed,y+12,4,1,ink);
    if (shore) box(x,y,2,16,paper);
  }
  if (t==='T') {
    box(x+2,y+12,13,4,dark);
    box(x+6,y+11,4,5,ink);
    for(let k=0;k<11;k++){
      const r=1+Math.floor(k*.6);
      box(x+8-r,y+k+1,r*2,2,ink);
      box(x+9-r,y+k+1,r*2-2,1,k%4===3 ? ink : light);
      box(x+8,y+k+1,r,1,dark);
    }
  }
  if (t==='f') for(const [a,b] of [[4,6],[10,10],[12,3]]){
    box(x+a,y+b,1,4,dark);
    box(x+a-1,y+b,3,2,paper);
    box(x+a,y+b,1,1,dark);
  }
  if (':<>'.includes(t)){
    box(x,y,16,16,paper);
    box(x+seed,y+5,3,1,light);
    box(x+10-seed,y+12,2,1,light);
    if(t!==':') for(let k=-4;k<=4;k++)
      box(x+7+(t==='>'?1:-1)*(2-Math.abs(k)),y+7+k,3,1,ink);
  }
  if(t==='='){
    box(x,y,16,16,ink);
    for(let k=0;k<16;k+=4) box(x+k,y+2,3,12,light);
    for(const a of [1,13]){
      box(x,y+a,16,1,paper);
      box(x+1,y+a-1,3,3,ink);
    }
  }
}

export function building(box,x,y,t,lit){
  const tower=t==='L', h=tower?48:32;
  box(x+4,y+10,24,h-10,ink);
  box(x+6,y+11,20,h-13,paper);
  if(tower){
    box(x+6,y+12,20,9,ink);
    box(x+8,y+13,16,6,lit?paper:dark);
    box(x+6,y+25,20,7,dark);
    if(lit) {
      for(const dx of [-3,29]) box(x+dx,y+15,6,2,paper);
    }
  }
  for(let k=0;k<13;k++){
    box(x+12-k,y+k,8+2*k,2,ink);
    box(x+13-k,y+k,6+2*k,1,k%4===3?ink:dark);
  }
  box(x+12,y+h-11,8,11,ink);
  box(x+14,y+h-9,4,9,dark);
  box(x+15,y+h-5,1,1,paper);
}

export function person(facing,npc=false,stride=0){
  const sheet=tiles(2,2), {box}=sheet;
  const ink=3, dark=2, paper=1, hat=npc?paper:ink;
  box(2,13,12,3,dark);
  box(3,3,10,12,ink);
  box(4,9,8,4,hat);
  box(4,11,8,1,hat===ink?paper:dark);
  box(4,4,8,4,paper);
  if(facing!=='up') for(const a of [5,9])
    box(a+(facing==='left'?-1:facing==='right'?1:0),5,1,2,ink);
  else box(4,5,8,3,dark);
  box(4,0,8,4,ink);
  box(5,1,6,3,hat);
  box(2,3,12,2,ink);
  box(3,3,10,1,hat);
  box(7,13,2,2,0);
  if(stride){
    const side=facing==='left'||facing==='right';
    const left=stride===1;
    box(2,13,12,3,0);
    box(3,13,10,1,ink);
    for(const leg of [0,1]){
      const raised=leg===Number(left);
      const x=4+leg*5+(side?(leg?1:-1):0);
      box(x,13,3,raised?1:2,ink);
      box(x+(side && facing==='left'?-1:0),raised?14:15,4,1,dark);
    }
    box(left?2:12,10,2,2,paper);
  }
  return sheet;
}

export function marker(){
  const mark=tiles(1,2);
  mark.box(0,0,8,10,3);
  mark.box(3,1,2,5,1);
  mark.box(3,7,2,2,1);
  return mark;
}

// Four 8x8 object tiles per prop. Shade 0 is transparent on OBJ.
export function prop(kind,open){
  const sprite=tiles(2,2),{box}=sprite;
  if(kind==='chest'){
    box(1,open?1:4,14,open?14:11,ink);
    box(2,open?2:5,12,open?5:3,dark);
    box(3,open?2:5,10,1,light);
    box(2,10,12,4,dark);
    for(const x of [3,12]) box(x,10,1,4,light);
    if(open) box(2,9,12,1,light);
    else {
      box(6,8,4,4,ink);
      box(7,8,2,3,light);
    }
  } else {
    box(1,1,14,15,ink);
    box(3,2,10,1,light);
    for(const x of [2,13]) box(x,3,1,13,dark);
    if(open){
      for(let i=0;i<3;i++) box(6-i,10+i*2,4+i*2,1,light);
    } else {
      for(const x of [4,7,10]) box(x,4,2,11,dark);
      box(4,8,8,1,ink);
      box(9,7,2,3,light);
    }
  }
  return sprite;
}
