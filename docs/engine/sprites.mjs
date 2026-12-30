import {tiles,pixel} from './video.mjs';
import {person} from './art.mjs';

export const frames=['npc',...['up','down','left','right'].flatMap(d=>[0,1,2].map(n=>d+n))];
export const npcDirections=['up','down','left','right'];
export function npcSheet(w,n,d='down'){
  const pixels=n.views?.[d]??n.pixels??w.sprites?.npc;
  return pixels?actorSheet(w,'npc',pixels):person(d,true);
}
export function actorSheet(w,key,data=w.sprites?.[key]){
  if(!data) return key==='npc'?person('down',true):person(key.slice(0,-1),false,Number(key.at(-1)));
  const sheet=tiles(2,2);
  for(let i=0;i<256;i++) sheet.box(i%16,i>>4,1,1,Number(data[i]));
  return sheet;
}
export function actorPixels(key,d){
  const {data}=d?person(d,true):actorSheet({},key);
  return Array.from({length:256},(_,i)=>pixel(data,(i>>7)*2+((i>>3)&1),i,i>>4)).join('');
}

// Battle art uses the background palette, with zero as white.
export function enemyPixels(sprite){
  // Two mirrored claws, eye stalks and a shell.
  const crab=[
    '  # #     ##    ',
    ' ## ##   #..#   ',
    ' ## ##   #.##   ',
    ' #####    ##    ',
    '  ###   ########',
    '   ##  #..++++++',
    '    ###..+++++++',
    '      #++++++++#',
    '   ###++++++++++',
    '  #   ##++++....',
    '    ##  ########',
    '   #  ##    ##  ',
    '     #     #    '];
  const dots=Array(32*16).fill(0);
  crab.forEach((row,y)=>[...row].forEach((p,x)=>{
    dots[y*32+x]=dots[y*32+31-x]=' .+#'.indexOf(p);
  }));
  if(sprite==='rock'){
    for(const x of [11,14,17,20]){
      const i=(x%2?5:4)*32+x;
      for(const offset of [0,32,64]) dots.fill(2,i+offset,i+offset+2);
      dots[i]=0;
    }
  }
  return dots.join('');
}
