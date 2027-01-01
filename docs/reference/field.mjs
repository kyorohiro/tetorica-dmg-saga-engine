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
  return {cells,terrain,links,actors,attributes:map.attributes,player:{...player,remaining:0}};
}

export function openingField(files){
  return initialField(files,'4833',{x:31,y:19,mask:2},new Uint8Array(32),[]);
}

// One accepted input poll, then one call per frame. Ordinary on-foot cells only.
export function stepDown({player:p,cells,attributes},down){
  const at=p.y*64+p.x;
  if(p.remaining){
    if(p.remaining===16)cells[at]|=128;
    if(--p.remaining===0){
      const attr=attributes[cells[at]&31];
      if(!(attr&4))p.mask=[0,2,1,0][attr&3];
      return 'arrived';
    }
    return 'moving';
  }
  if(!down)return 'idle';
  const target=cells[at+64];
  if(target===undefined)return 'unsupported';
  if(target&128)return 'occupied';
  const attr=attributes[target&31];
  if((target&64)||!Number.isInteger(attr)||attr>=128)return 'unsupported';
  if((attr&3)===3||(attr&p.mask))return 'blocked';
  cells[at]&=127;
  p.y++;
  p.remaining=16;
  return 'started';
}

export function openingSample(field){
  const {x,y,remaining,mask}=field.player;
  return [x,y,Number(remaining>0),mask,field.cells[19*64+31],field.cells[20*64+31]];
}

// 3249 through 3274. Selection only, before movement and terrain checks.
// The three random streams advance independently, including empty slot draws.
export function drawNpcMove(ram,table){
  const draw=(address,mask)=>table[++ram[address]&255]&mask;
  if(draw(0xa1,3))return;
  const slot=draw(0xa0,15);
  if(ram[0x600+16*slot]&0xc0)return {slot};
  return {slot,direction:draw(0xc0+slot,3)};
}
