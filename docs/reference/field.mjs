import {drawTiles} from '../viewer/terrain.mjs';
import {evaluate,exits} from '../viewer/maps.mjs';

// Static placement before the first field update. No cartridge or CPU input.
export function initialField(files,id,player,state,flags){
  const map=files.get('maps/'+id+'.json');
  const terrain=drawTiles(map.terrain,state);
  const cells=terrain.slice();
  const links=exits(map,terrain);
  if(links.length>32)throw RangeError('イベント番号が32件を超えています');
  for(const {x,y,index,layer} of links)cells[y*64+x]=64|layer|index;
  const actors=evaluate(files.get('npc/'+id+'.json'),state,flags).filter(r=>r.slot);
  for(const {x,y} of [player,...actors]){
    if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=64||y>=64)
      throw RangeError('配置座標が範囲外です');
    cells[y*64+x]|=128;
  }
  return {cells,terrain,links,actors};
}

export function openingField(files){
  return initialField(files,'4833',{x:31,y:19},new Uint8Array(32),[]);
}
