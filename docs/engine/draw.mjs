import {tiles,video,raster} from './video.mjs';
import {dialogue} from './kana.mjs';
import {tileAt} from './field.mjs';

// Distance in whole pixels along one adjacent-cell move.
export function walkPose(previous,current,pixels,foot){
  return {
    x:previous.x*16+(current.x-previous.x)*pixels,
    y:previous.y*16+(current.y-previous.y)*pixels,
    stride:pixels>=2 && pixels<14?foot+1:0
  };
}

// The player position is the top left of a 16 px sprite, in world pixels.
export function camera(map,player){
  const offset=(pos,size,view)=>Math.max(0,Math.min(pos+8-view/2,size*16-view));
  return {
    x:offset(player.x,map.rows[0].length,160),
    y:offset(player.y,map.rows.length,144)
  };
}

function background(world,s){
  const ink=3, dark=2, light=1, paper=0;
  const map=world.maps[s.map];
  const sheet=tiles(map.rows[0].length*2,map.rows.length*2);
  const {box}=sheet;
  const buildings=[];
  map.rows.forEach((row,j)=>[...row].forEach((_,i)=>{
    const t=tileAt(world,s,i,j),x=i*16,y=j*16;
    const seed=(i*7+j*13+i*j)%11;

    box(x,y,16,16,light);
    box(x+seed,y+3,2,2,dark);
    box(x+seed+3,y+1,1,3,dark);
    box(x+12-seed,y+12,2,1,paper);
    if (t==='~') {
      box(x,y,16,16,dark);
      box(x+seed,y+5,5,1,light);
      box(x+11-seed,y+12,4,1,ink);
      if (tileAt(world,s,i-1,j)!=='~' && i) box(x,y,2,16,paper);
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
    if((t==='H'||t==='L') && row[i-1]!==t && map.rows[j-1][i]!==t){
      buildings.push({x,y,t});
    }
  }));
  for(const {x,y,t} of buildings){
    const tower=t==='L', h=tower?48:32;
    box(x+4,y+10,24,h-10,ink);
    box(x+6,y+11,20,h-13,paper);
    if(tower){
      box(x+6,y+12,20,9,ink);
      box(x+8,y+13,16,6,s.flags.light?paper:dark);
      box(x+6,y+25,20,7,dark);
      if(s.flags.light) {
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
  return sheet;
}

function person(facing,npc=false,stride=0){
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

function scene(world,s){
  const v=video();
  v.upload(tiles(1,1)); // Unwritten map entries point to blank tile 0.
  v.mapTiles(v.bg,background(world,s));
  const npc=v.upload(person('down',true));
  const hero={};
  for(const dir of ['up','down','left','right']) hero[dir]=[0,1,2].map(step=>v.upload(person(dir,false,step)));
  const mark=tiles(1,2);
  mark.box(0,0,8,10,3);
  mark.box(3,1,2,5,1);
  mark.box(3,7,2,2,1);
  const icon=v.upload(mark);
  if(s.dialogue){
    const windowTiles=tiles(20,6);
    dialogue(windowTiles.box,s.dialogue);
    v.mapTiles(v.win,windowTiles);
    v.wy=100;
  }
  return {v,npc,hero,icon};
}

// Rebuild tile data only when map content changes. Walking updates SCX/SCY and OAM.
export function renderer(world){
  let previous, assets;
  return (s,player={x:s.x*16,y:s.y*16})=>{
    const map=world.maps[s.map];
    const key=[map,s.items.includes('pass'),!!s.flags.light,s.dialogue];
    if(!previous || key.some((value,i)=>value!==previous[i])){
      assets=scene(world,s);
      previous=key;
    }
    const {v,npc,hero,icon}=assets;
    const origin=camera(map,player);
    v.scx=origin.x;
    v.scy=origin.y;
    const x=map.npc.x*16-origin.x,y=map.npc.y*16-origin.y;
    for(let i=0;i<4;i++){
      const dx=i%2*8,dy=(i>>1)*8;
      v.object(i,player.x-origin.x+dx,player.y-origin.y+dy,hero[s.facing][player.stride??0][i]);
      v.object(i+4,x+dx,y+dy,npc[i]);
    }
    v.object(8,x+4,y-11,icon[0]);
    v.object(9,x+4,y-3,icon[1]);
    return v;
  };
}

export function display(ctx,world){
  const build=renderer(world), image=ctx.createImageData(160,144);
  return (s,player)=>{
    const v=build(s,player);
    raster(v,image.data);
    ctx.putImageData(image,0,0);
    return v;
  };
}
